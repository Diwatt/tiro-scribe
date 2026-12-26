#!/usr/bin/env python3
"""TS decoding loop for the turbo .pte programs (runtime ExecuTorch Python).

Replicates the HF generate logit processors for both modes:
  notimestamps: prompt [SOT, fr, transcribe, <|notimestamps|>]
  timestamps:   prompt [SOT, fr, transcribe] + WhisperTimeStampLogitsProcessor
                (pairing, monotonicity, max_initial_timestamp_index=50,
                detect-from-logprob), plus suppress/begin-suppress tokens in the
                same order as HF _retrieve_logit_processors.
"""

import statistics
import time

import torch

from whisper_contract import WhisperContract, WhisperPrograms


class WhisperDecoder:
    ENCODER_PTE = WhisperContract.resolve_program_path('encode', 'fp32')
    STATE_PTE = WhisperContract.resolve_program_path('state', 'fp32')
    SAMPLE_RATE = WhisperContract.SAMPLE_RATE
    EOS = WhisperContract.EOS
    NOTIMESTAMPS = WhisperContract.NOTIMESTAMPS
    TS_BEGIN = WhisperContract.TS_BEGIN
    MAX_INITIAL_TIMESTAMP_INDEX = WhisperContract.MAX_INITIAL_TIMESTAMP_INDEX
    BEGIN_SUPPRESS_TOKENS = WhisperContract.BEGIN_SUPPRESS_TOKENS

    def __init__(self, programs: WhisperPrograms) -> None:
        self.programs = programs

    @classmethod
    def load(cls) -> 'WhisperDecoder':
        return cls(WhisperPrograms.load(cls.ENCODER_PTE, cls.STATE_PTE))

    @classmethod
    def apply_logit_processors(cls, logits, generated, is_first_generated_step, mode, suppress_ids):
        """Mirrors the production TS TokenRules order a′ (docs/handoff-turbo.md):
        timestamp grammar and mass gate on the raw scores, then suppressions,
        then begin-suppressions. Deliberately not transformers'
        SuppressTokensLogitsProcessor + WhisperTimeStampLogitsProcessor order,
        which suppresses before the mass gate (a suppressed id then never
        weighs in); the TS/device reference is a′."""
        if mode == 'timestamps':
            logits[cls.NOTIMESTAMPS] = -float('inf')
            last_was_ts = len(generated) >= 1 and generated[-1] >= cls.TS_BEGIN
            penultimate_was_ts = len(generated) < 2 or generated[-2] >= cls.TS_BEGIN
            if last_was_ts:
                if penultimate_was_ts:  # two timestamps in a row: text must follow
                    logits[cls.TS_BEGIN:] = -float('inf')
                else:  # timestamp just emitted: only EOS or the next timestamp
                    logits[:cls.EOS] = -float('inf')
            timestamps = [token for token in generated if token >= cls.TS_BEGIN]
            ts_last = cls.TS_BEGIN  # no timestamp before the first one is sampled
            if timestamps:
                ts_last = timestamps[-1] if (last_was_ts and not penultimate_was_ts) else timestamps[-1] + 1
            logits[cls.TS_BEGIN:ts_last] = -float('inf')
            if is_first_generated_step:
                logits[:cls.TS_BEGIN] = -float('inf')
                logits[cls.TS_BEGIN + cls.MAX_INITIAL_TIMESTAMP_INDEX + 1:] = -float('inf')
            logprobs = torch.nn.functional.log_softmax(logits.float(), dim=-1)
            timestamp_logprob = logprobs[cls.TS_BEGIN:].logsumexp(dim=-1)
            max_text_logprob = logprobs[:cls.TS_BEGIN].max(dim=-1).values
            if timestamp_logprob > max_text_logprob:
                logits[:cls.TS_BEGIN] = -float('inf')
        logits[suppress_ids] = -float('inf')
        if is_first_generated_step:
            logits[list(cls.BEGIN_SUPPRESS_TOKENS)] = -float('inf')
        return logits

    @classmethod
    def next_seek(cls, generated: list[int], seek_frames: int, total_frames: int) -> int:
        """Exact HF _retrieve_segment seek rules (chunk tokens, EOS already stripped):
        - single timestamp ending ([text, ts]): the chunk covered the rest of the audio
        - consecutive timestamp pairs: seek to the FIRST ts of the last pair
          (predictions after the last end-of-segment are thrown away)
        - otherwise: the chunk consumed seek_num_frames (the rest)"""
        ts_flags = [token >= cls.TS_BEGIN for token in generated]
        if ts_flags[-2:] == [False, True]:
            return total_frames
        pair_ends = [index + 1 for index in range(len(ts_flags) - 1) if ts_flags[index] and ts_flags[index + 1]]
        if pair_ends:
            return seek_frames + (generated[pair_ends[-1] - 1] - cls.TS_BEGIN) * 2  # input_stride = 2
        return total_frames

    def decode_window(self, waveform, mode, suppress_ids, max_new_tokens, cache_length,
                      sample_rate=SAMPLE_RATE, initial_prompt_tokens=None):
        """Greedy decode of one window, multi-segment (timestamps mode).

        HF Whisper short-form with return_timestamps=True re-segments: when the
        model closes a segment (EOS after a closing timestamp pair), HF advances
        the seek to the last emitted timestamp and re-decodes the remaining audio
        as a new segment (probe_generate_ts: a second full-prompt prefill appears).
        This loop replicates that: EOS -> seek += (last_ts - TS_BEGIN) * 2 frames
        -> re-encode the remaining waveform -> decode again; concatenated tokens
        exclude the per-segment EOS. Returns (tokens, timings dict).

        initial_prompt_tokens: optional conditioning tokens appended to the task
        prompt (Whisper initial_prompt) — used to bias the decoding style (e.g.
        keep hesitations). cache_length must cover len(prompt)+max_new_tokens."""
        assert mode in ('notimestamps', 'timestamps')
        prompt = WhisperContract.build_prompt(mode, initial_prompt_tokens)
        total_frames = int(waveform.shape[0]) * 100 // sample_rate  # mel frames of the full window
        seek_frames = 0
        tokens_all = []
        step_durations_ms = []
        nb_segments = 0

        while seek_frames < total_frames:
            nb_segments += 1
            seek_tensor = torch.tensor([seek_frames], dtype=torch.int64)
            encodings = self.programs.encoder.execute([waveform, seek_tensor])[0]
            self.programs.fill.execute([encodings])

            tokens = list(prompt)
            generated = []
            position = 0
            stop = False
            while True:
                started = time.perf_counter()
                logits = WhisperContract.execute_step(self.programs.step, tokens[position], position)
                step_durations_ms.append(1e3 * (time.perf_counter() - started))
                is_first_generated_step = position + 1 == len(prompt)
                logits = self.apply_logit_processors(logits, generated, is_first_generated_step, mode, list(suppress_ids))
                predicted = int(logits.argmax())
                position += 1
                if position < len(tokens):
                    continue  # still consuming the prompt
                if predicted == self.EOS:
                    # HF strips the EOS, splits the chunk at consecutive timestamp
                    # pairs (_retrieve_segment) and advances the seek accordingly.
                    tokens_all.extend(generated)
                    seek_frames = self.next_seek(generated, seek_frames, total_frames)
                    if seek_frames >= total_frames:
                        stop = True
                    break
                generated.append(predicted)
                tokens.append(predicted)
                if len(generated) >= max_new_tokens or position >= cache_length:
                    tokens_all.extend(generated)
                    new_seek = self.next_seek(generated, seek_frames, total_frames)
                    if new_seek > seek_frames:
                        seek_frames = new_seek
                    else:
                        stop = True
                    break
            if stop:
                break

        timings = {
            'nb_segments': nb_segments,
            'nb_steps': len(step_durations_ms),
            'step_median_ms': statistics.median(step_durations_ms),
            'step_min_ms': min(step_durations_ms),
            'step_mean_ms': statistics.fmean(step_durations_ms),
        }
        return tokens_all, timings
