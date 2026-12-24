#!/usr/bin/env python3
"""Reference (single-pass, HF-processor) decoder of the Mac reference.

Holds the production TS guards and segment shaping used by the reference
generator and the state/policy validations.
"""

import math
import time

import torch

from whisper_contract import WhisperContract, WhisperPrograms
from whisper_decode import WhisperDecoder


class ReferenceDecoder:
    LOOP_REVIEW_TOKENS = 32
    LOOP_MIN_TOKENS = 32
    LOOP_COMPRESSION_RATIO = 5
    LOOP_BREAK_CONFIDENCE = 0.2
    WINDOW_MS = WhisperContract.WINDOW_MS
    MS_PER_TIMESTAMP = WhisperContract.MS_PER_TIMESTAMP

    def __init__(self, token_ids_config: dict) -> None:
        self.token_ids_config = token_ids_config
        self.prompt = [token_ids_config['sot'], token_ids_config['fr'], token_ids_config['transcribe']]
        self.eos = token_ids_config['eos']
        self.ts_begin = token_ids_config['tsBegin']

    def is_stuck_loop(self, generated):
        if len(generated) < self.LOOP_MIN_TOKENS:
            return False, None
        recent = generated[-self.LOOP_REVIEW_TOKENS:]
        ratio = len(recent) / len(set(recent))
        return ratio > self.LOOP_COMPRESSION_RATIO, ratio

    def loop_period_at_tail(self, tail):
        """The TS loopPeriodAtTail: the trailing period repeated the most, or None
        when no period beats a single occurrence."""
        best_period, best_repetitions = None, 1
        for period in range(1, self.LOOP_REVIEW_TOKENS // 2 + 1):
            repetitions = 1
            while WhisperContract.block_repeats(tail, period, repetitions + 1):
                repetitions += 1
            if repetitions > best_repetitions:
                best_repetitions, best_period = repetitions, period
        return best_period

    def cut_repeated_pattern(self, tokens, log_probs):
        """The TS cutRepeatedPattern: keep one occurrence of the repeated pattern."""
        period = self.loop_period_at_tail(tokens)
        if period is None:
            return tokens, log_probs
        repetitions = 1
        while WhisperContract.block_repeats(tokens, period, repetitions + 1):
            repetitions += 1
        dropped = period * (repetitions - 1)
        if not dropped:
            return tokens, log_probs
        return tokens[:-dropped], log_probs[:-dropped]

    @staticmethod
    def picked_log_probability(logits, token):
        """TokenScores.logProbabilityOf: ln of the softmax probability at the
        picked token over the processed scores (forbidden ids sit at -inf)."""
        log_probs = torch.nn.functional.log_softmax(logits.float(), dim=-1)
        return float(log_probs[token])

    def choose(self, step, token, position, generated, first_step):
        """The reference choice: HF logit processors on the raw decode_step scores."""
        logits = WhisperContract.execute_step(step, token, position)
        processed = WhisperDecoder.apply_logit_processors(
            logits, generated, first_step, 'timestamps', self.token_ids_config['suppress']
        )
        picked = int(processed.argmax())
        return picked, self.picked_log_probability(processed, picked)

    def decode_window(self, programs: WhisperPrograms, waveform, choose_token=None) -> dict:
        """The TS generateTokens: one encode, one fill, prompt priming, one loop.
        Returns the record fields the device bench reports too.

        choose_token(step, token, position, generated, first_step) picks the next
        token and its log probability; the default applies the reference HF logit
        processors, the policy validation injects the in-graph choice."""
        chooser = choose_token or self.choose
        encode_started = time.perf_counter()
        encodings = programs.encoder.execute([waveform, torch.tensor([0], dtype=torch.int64)])[0]
        encode_ms = (time.perf_counter() - encode_started) * 1000
        decode_started = time.perf_counter()
        programs.fill.execute([encodings])

        nb_max_generated = WhisperContract.CACHE_LENGTH - len(self.prompt)
        generated, generated_log_probs = [], []
        position = 0
        last = None
        nb_steps = 0
        for prompt_position in range(len(self.prompt)):
            if prompt_position + 1 < len(self.prompt):
                programs.step.execute(list(WhisperContract.step_inputs(self.prompt[prompt_position], position)))
            else:
                last, log_prob = chooser(programs.step, self.prompt[prompt_position], position, generated, True)
                generated.append(last)
                generated_log_probs.append(log_prob)
            position += 1
            nb_steps += 1

        loop_broken = False
        ratio_at_cut = None
        loop_break_ms = None
        truncated = False
        while len(generated) < nb_max_generated:
            if last == self.eos:
                break
            stuck, ratio = self.is_stuck_loop(generated)
            if stuck:
                loop_break_ms = WhisperContract.last_audio_ms(generated, self.ts_begin)
                generated, generated_log_probs = self.cut_repeated_pattern(generated, generated_log_probs)
                loop_broken = True
                ratio_at_cut = ratio
                truncated = True
                break
            last, log_prob = chooser(programs.step, last, position, generated, False)
            position += 1
            nb_steps += 1
            generated.append(last)
            generated_log_probs.append(log_prob)
        else:
            truncated = len(generated) >= nb_max_generated

        decode_ms = (time.perf_counter() - decode_started) * 1000
        return {
            'tokenIds': generated,
            'tokenLogProbs': generated_log_probs,
            'nbTokens': len(generated),
            'nbDecodeSteps': nb_steps,
            'eosReached': last == self.eos,
            'isTruncated': truncated,
            'nbLoopBreaks': 1 if loop_broken else 0,
            'loopBreakMs': loop_break_ms,
            'ratioAtCut': ratio_at_cut,
            'encodeMs': encode_ms,
            'decodeMs': decode_ms,
        }

    def segments_from_tokens(self, tokens, token_log_probs, is_loop_broken, tokenizer):
        """The TS segmentsFromTokens: a closed timestamp pair frames one segment,
        trailing text under an unclosed timestamp closes at the window length
        (nothing is dropped). Confidence = exp(mean log prob) of the segment's
        text tokens; a broken loop forces the low confidence on its segment."""
        segments = []
        start_ms = None
        text_tokens, text_log_probs = [], []

        def append(end_ms, loop_tail):
            if start_ms is None or not text_tokens:
                return
            mean_log_prob = sum(text_log_probs) / len(text_log_probs)
            confidence = self.LOOP_BREAK_CONFIDENCE if loop_tail else math.exp(mean_log_prob)
            segments.append({
                'startMs': start_ms,
                'endMs': end_ms,
                'text': tokenizer.decode(text_tokens, skip_special_tokens=True),
                'confidence': confidence,
                'nbTokens': len(text_tokens),
            })
            text_tokens.clear()
            text_log_probs.clear()

        for token, log_prob in zip(tokens, token_log_probs):
            if token == self.eos:
                break
            if token >= self.ts_begin:
                end_ms = (token - self.ts_begin) * self.MS_PER_TIMESTAMP
                append(end_ms, False)
                start_ms = end_ms
                continue
            if start_ms is None:
                start_ms = 0
            text_tokens.append(token)
            text_log_probs.append(log_prob)
        append(self.WINDOW_MS, is_loop_broken)

        return segments
