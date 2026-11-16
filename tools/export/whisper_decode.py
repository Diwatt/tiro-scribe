#!/usr/bin/env python3
"""TS decoding loop for the turbo .pte programs (runtime ExecuTorch Python).

Replicates the HF generate logit processors for both modes:
  notimestamps: prompt [SOT, fr, transcribe, <|notimestamps|>]
  timestamps:   prompt [SOT, fr, transcribe] + WhisperTimeStampLogitsProcessor
                (pairing, monotonicity, max_initial_timestamp_index=50,
                detect-from-logprob), plus suppress/begin-suppress tokens in the
                same order as HF _retrieve_logit_processors."""

import os
import statistics
import time

import torch
from executorch.runtime import Runtime
from export_turbo_pte_v2 import CACHE_LENGTH, MAX_NEW_TOKENS  # contract constants

SOT = 50258
FR = 50265
TRANSCRIBE = 50360
NOTIMESTAMPS = 50364
TS_BEGIN = 50365  # no_timestamps_token_id + 1
EOS = 50257
MAX_INITIAL_TIMESTAMP_INDEX = 50
BEGIN_SUPPRESS_TOKENS = (220, 50257)

PROMPT_NO_TIMESTAMPS = (SOT, FR, TRANSCRIBE, NOTIMESTAMPS)
PROMPT_TIMESTAMPS = (SOT, FR, TRANSCRIBE)

# .pte variant under test: fp32 by default, or int8/int4 via TURBO_VARIANT
ENCODER_PTE = os.environ.get('TURBO_ENCODER_PTE', 'fixtures-local/turbo_encode_xnnpack_fp32.pte')
STATE_PTE = os.environ.get('TURBO_STATE_PTE', 'fixtures-local/turbo_state_xnnpack_fp32.pte')
TARGET_SAMPLES = 16_000 * 30  # encoder contract: one padded 30 s window


def center_pad(waveform, target_length: int):
    if waveform.shape[0] >= target_length:
        return waveform[:target_length].clone()
    padding_total = target_length - waveform.shape[0]
    left = padding_total // 2
    right = padding_total - left
    return torch.nn.functional.pad(waveform, (left, right))


def apply_logit_processors(logits, generated, is_first_generated_step, mode, suppress_ids):
    """Same processors, same order as HF Whisper _retrieve_logit_processors."""
    if mode == 'timestamps':
        logits[NOTIMESTAMPS] = -float('inf')
        last_was_ts = len(generated) >= 1 and generated[-1] >= TS_BEGIN
        penultimate_was_ts = len(generated) < 2 or generated[-2] >= TS_BEGIN
        if last_was_ts:
            if penultimate_was_ts:  # two timestamps in a row: text must follow
                logits[TS_BEGIN:] = -float('inf')
            else:  # timestamp just emitted: only EOS or the next timestamp
                logits[:EOS] = -float('inf')
        timestamps = [token for token in generated if token >= TS_BEGIN]
        ts_last = TS_BEGIN  # no timestamp before the first one is sampled
        if timestamps:
            ts_last = timestamps[-1] if (last_was_ts and not penultimate_was_ts) else timestamps[-1] + 1
        logits[TS_BEGIN:ts_last] = -float('inf')
        if is_first_generated_step:
            logits[:TS_BEGIN] = -float('inf')
            logits[TS_BEGIN + MAX_INITIAL_TIMESTAMP_INDEX + 1:] = -float('inf')
        logprobs = torch.nn.functional.log_softmax(logits.float(), dim=-1)
        timestamp_logprob = logprobs[TS_BEGIN:].logsumexp(dim=-1)
        max_text_logprob = logprobs[:TS_BEGIN].max(dim=-1).values
        if timestamp_logprob > max_text_logprob:
            logits[:TS_BEGIN] = -float('inf')
    logits[suppress_ids] = -float('inf')
    if is_first_generated_step:
        logits[list(BEGIN_SUPPRESS_TOKENS)] = -float('inf')
    return logits


def next_seek(generated: list[int], seek_frames: int, total_frames: int) -> int:
    """Exact HF _retrieve_segment seek rules (chunk tokens, EOS already stripped):
    - single timestamp ending ([text, ts]): the chunk covered the rest of the audio
    - consecutive timestamp pairs: seek to the FIRST ts of the last pair
      (predictions after the last end-of-segment are thrown away)
    - otherwise: the chunk consumed seek_num_frames (the rest)"""
    ts_flags = [token >= TS_BEGIN for token in generated]
    if ts_flags[-2:] == [False, True]:
        return total_frames
    pair_ends = [index + 1 for index in range(len(ts_flags) - 1) if ts_flags[index] and ts_flags[index + 1]]
    if pair_ends:
        return seek_frames + (generated[pair_ends[-1] - 1] - TS_BEGIN) * 2  # input_stride = 2
    return total_frames


def decode_window(runtime, waveform, mode, suppress_ids, max_new_tokens, cache_length, sample_rate=16_000, initial_prompt_tokens=None):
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
    conditioning = list(initial_prompt_tokens or [])
    if mode == 'notimestamps':
        prompt = [SOT, FR, TRANSCRIBE] + conditioning + [NOTIMESTAMPS]
    else:
        prompt = [SOT, FR, TRANSCRIBE] + conditioning
    total_frames = int(waveform.shape[0]) * 100 // sample_rate  # mel frames of the full window
    seek_frames = 0
    tokens_all = []
    step_durations_ms = []
    nb_segments = 0

    encode_method = runtime.load_program(ENCODER_PTE).load_method('forward')
    state_program = runtime.load_program(STATE_PTE)
    fill = state_program.load_method('fill_cross_kv')
    step = state_program.load_method('decode_step')

    while seek_frames < total_frames:
        nb_segments += 1
        seek_tensor = torch.tensor([seek_frames], dtype=torch.int64)
        encodings = encode_method.execute([waveform, seek_tensor])[0]
        fill.execute([encodings])

        tokens = list(prompt)
        generated = []
        position = 0
        stop = False
        while True:
            write_mask = torch.zeros(cache_length)
            write_mask[position] = 1.0
            active_mask = torch.zeros(cache_length)
            active_mask[:position + 1] = 1.0
            current = torch.tensor([[tokens[position]]], dtype=torch.int64)
            position_tensor = torch.tensor([[position]], dtype=torch.int64)
            started = time.perf_counter()
            logits = step.execute([current, position_tensor, write_mask, active_mask])[0].flatten()
            step_durations_ms.append(1e3 * (time.perf_counter() - started))
            is_first_generated_step = position + 1 == len(prompt)
            logits = apply_logit_processors(logits, generated, is_first_generated_step, mode, list(suppress_ids))
            predicted = int(logits.argmax())
            position += 1
            if position < len(tokens):
                continue  # still consuming the prompt
            if predicted == EOS:
                # HF strips the EOS, splits the chunk at consecutive timestamp
                # pairs (_retrieve_segment) and advances the seek accordingly.
                tokens_all.extend(generated)
                seek_frames = next_seek(generated, seek_frames, total_frames)
                if seek_frames >= total_frames:
                    stop = True
                break
            generated.append(predicted)
            tokens.append(predicted)
            if len(generated) >= max_new_tokens or position >= cache_length:
                tokens_all.extend(generated)
                new_seek = next_seek(generated, seek_frames, total_frames)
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


def load_runtime():
    return Runtime.get()
