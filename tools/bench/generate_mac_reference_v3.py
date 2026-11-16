#!/usr/bin/env python3
"""Mac reference for the free-decode device bench — the TS WhisperTranscriber, 1:1.

Replicates the production TS loop (2a47a9f) under the exported .pte pair,
single pass per window: tail padding (FixedLengthBuffer.fit, NOT center_pad),
one encode, one fill_cross_kv, the [SOT, fr, transcribe] prompt primed step by
step, then one continuous decode with HF logit processors. The only guard is
the production one: a rolling 32-token tail with a distinct-token ratio above
5 is a stuck loop — the decode stops, the repeated pattern is cut back to one
occurrence (the TS loopPeriodAtTail search), the kept stream carries
LOOP_BREAK_CONFIDENCE on its trailing segment and the cut position is recorded
as loopBreakMs (window time of the last emitted timestamp).

Every picked token stores its log-softmax log probability over the processed
scores (TokenScores.logProbabilityOf), so segments carry the same confidence
the device computes: exp(mean log prob) of the segment's text tokens, 0.2 when
the segment holds a broken loop.

Token ids are cross-checked against the model's own generation_config.json and
added_tokens.json (the TS reads them from the bundle): the hard-coded ids in
whisper_decode must match, the script refuses to run otherwise.

Window 1 is the voice over the jingle — a known limitation of the fixture set.
It is flagged knownLimitation here and the scorer must keep it out of the
aggregate.

"v3" note: the old ts_results files (8da8w-v3_*.json) were named after an
export prefix whose .pte files are gone; the "v3" that still means something
is the windowing (fixtures-local/podcast_windows/v3, 27 windows). This script
regenerates the reference against the record v2 pair.

Usage:
  fixtures-local/.venv/bin/python fixtures-local/generate_mac_reference_v3.py
  WINDOW_LIMIT=2  # smoke run: first N windows only
  TURBO_ENCODER_PTE / TURBO_STATE_PTE override the pair (default record int8 v2)
Output: fixtures-local/mac_reference_v3.json
"""

import json
import math
import os
import re
import sys
import time
from pathlib import Path

import soundfile as sf
import torch
from transformers import AutoTokenizer

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / 'export'))

from whisper_decode import (  # noqa: E402
    EOS,
    MAX_INITIAL_TIMESTAMP_INDEX,
    NOTIMESTAMPS,
    TS_BEGIN,
    apply_logit_processors,
    load_runtime,
)
from export_turbo_pte_v2 import CACHE_LENGTH  # noqa: E402

FIXTURES = Path('fixtures-local')
ENCODER_PTE = os.environ.get('TURBO_ENCODER_PTE', 'fixtures-local/turbo_encode_xnnpack_8da8w-v2.pte')
STATE_PTE = os.environ.get('TURBO_STATE_PTE', 'fixtures-local/turbo_state_xnnpack_8da8w-v2.pte')
WINDOWS_DIR = FIXTURES / 'podcast_windows' / 'v3'
MODEL_DIR = FIXTURES / 'models' / 'whisper-large-v3-turbo'
REPORT_PATH = FIXTURES / 'mac_reference_v3.json'
WINDOW_LIMIT = int(os.environ.get('WINDOW_LIMIT', '0'))
TARGET_SAMPLES = 16_000 * 30
WINDOW_MS = 30_000
MS_PER_TIMESTAMP = 20

# The TS guards, verbatim (WhisperTranscriber constants).
LOOP_REVIEW_TOKENS = 32
LOOP_MIN_TOKENS = LOOP_REVIEW_TOKENS
LOOP_COMPRESSION_RATIO = 5
LOOP_BREAK_CONFIDENCE = 0.2


def read_token_ids():
    """The ids the TS reads from the bundle, plus the cross-check against
    whisper_decode's hard-coded constants."""
    config = json.loads((MODEL_DIR / 'generation_config.json').read_text(encoding='utf-8'))
    added = json.loads((MODEL_DIR / 'added_tokens.json').read_text(encoding='utf-8'))
    timestamp_ids = [
        token_id for content, token_id in added.items() if re.fullmatch(r'<\|\d+\.\d{2}\|>', content)
    ]
    if not timestamp_ids:
        raise SystemExit('added_tokens.json carries no timestamp token')
    ts_begin = min(timestamp_ids)
    checks = {
        'SOT (decoder_start_token_id)': (config['decoder_start_token_id'], 50258),
        'EOS (eos_token_id)': (config['eos_token_id'], EOS),
        'notimestamps (no_timestamps_token_id)': (config['no_timestamps_token_id'], NOTIMESTAMPS),
        'timestampBegin (added_tokens <|0.00|>)': (ts_begin, TS_BEGIN),
        'maxInitialTimestampIndex': (config['max_initial_timestamp_index'], MAX_INITIAL_TIMESTAMP_INDEX),
    }
    for label, (read, expected) in checks.items():
        if read != expected:
            raise SystemExit(f'{label}: config says {read}, whisper_decode hard-codes {expected} — refusing')
    return {
        'sot': config['decoder_start_token_id'],
        'fr': config['lang_to_id']['<|fr|>'],
        'transcribe': config['task_to_id']['transcribe'],
        'eos': config['eos_token_id'],
        'tsBegin': ts_begin,
        'suppress': list(config['suppress_tokens']),
    }


def is_stuck_loop(generated):
    if len(generated) < LOOP_MIN_TOKENS:
        return False, None
    recent = generated[-LOOP_REVIEW_TOKENS:]
    ratio = len(recent) / len(set(recent))
    return ratio > LOOP_COMPRESSION_RATIO, ratio


def block_repeats(tail, period, repetitions):
    required = period * repetitions
    if len(tail) < required:
        return False
    for offset in range(period):
        reference = tail[-1 - offset]
        for repetition in range(1, repetitions):
            if tail[-1 - offset - repetition * period] != reference:
                return False
    return True


def loop_period_at_tail(tail):
    """The TS loopPeriodAtTail: the trailing period repeated the most, or None
    when no period beats a single occurrence."""
    best_period, best_repetitions = None, 1
    for period in range(1, LOOP_REVIEW_TOKENS // 2 + 1):
        repetitions = 1
        while block_repeats(tail, period, repetitions + 1):
            repetitions += 1
        if repetitions > best_repetitions:
            best_repetitions, best_period = repetitions, period
    return best_period


def cut_repeated_pattern(tokens, log_probs):
    """The TS cutRepeatedPattern: keep one occurrence of the repeated pattern."""
    period = loop_period_at_tail(tokens)
    if period is None:
        return tokens, log_probs
    repetitions = 1
    while block_repeats(tokens, period, repetitions + 1):
        repetitions += 1
    dropped = period * (repetitions - 1)
    if not dropped:
        return tokens, log_probs
    return tokens[:-dropped], log_probs[:-dropped]


def step_token(step, token, position):
    write_mask = torch.zeros(CACHE_LENGTH)
    write_mask[position] = 1.0
    active_mask = torch.zeros(CACHE_LENGTH)
    active_mask[:position + 1] = 1.0
    current = torch.tensor([[token]], dtype=torch.int64)
    position_tensor = torch.tensor([[position]], dtype=torch.int64)
    return step.execute([current, position_tensor, write_mask, active_mask])[0].flatten()


def picked_log_probability(logits, token):
    """TokenScores.logProbabilityOf: ln of the softmax probability at the
    picked token over the processed scores (forbidden ids sit at -inf)."""
    log_probs = torch.nn.functional.log_softmax(logits.float(), dim=-1)
    return float(log_probs[token])


def decode_window(encoder, fill, step, waveform, prompt, token_ids_config):
    """The TS generateTokens: one encode, one fill, prompt priming, one loop.
    Returns the record fields the device bench reports too."""
    encode_started = time.perf_counter()
    encodings = encoder.execute([waveform, torch.tensor([0], dtype=torch.int64)])[0]
    encode_ms = (time.perf_counter() - encode_started) * 1000
    decode_started = time.perf_counter()
    fill.execute([encodings])

    nb_max_generated = CACHE_LENGTH - len(prompt)
    generated, generated_log_probs = [], []
    position = 0
    last = None
    nb_steps = 0
    for prompt_position in range(len(prompt)):
        logits = step_token(step, prompt[prompt_position], position)
        position += 1
        nb_steps += 1
        if prompt_position + 1 < len(prompt):
            continue
        processed = apply_logit_processors(logits, generated, True, 'timestamps', token_ids_config['suppress'])
        last = int(processed.argmax())
        generated.append(last)
        generated_log_probs.append(picked_log_probability(processed, last))

    loop_broken = False
    ratio_at_cut = None
    loop_break_ms = None
    truncated = False
    while len(generated) < nb_max_generated:
        if last == token_ids_config['eos']:
            break
        stuck, ratio = is_stuck_loop(generated)
        if stuck:
            loop_break_ms = last_audio_ms(generated, token_ids_config['tsBegin'])
            generated, generated_log_probs = cut_repeated_pattern(generated, generated_log_probs)
            loop_broken = True
            ratio_at_cut = ratio
            truncated = True
            break
        logits = step_token(step, last, position)
        position += 1
        nb_steps += 1
        processed = apply_logit_processors(logits, generated, False, 'timestamps', token_ids_config['suppress'])
        last = int(processed.argmax())
        generated.append(last)
        generated_log_probs.append(picked_log_probability(processed, last))
    else:
        truncated = len(generated) >= nb_max_generated

    decode_ms = (time.perf_counter() - decode_started) * 1000
    return {
        'tokenIds': generated,
        'tokenLogProbs': generated_log_probs,
        'nbTokens': len(generated),
        'nbDecodeSteps': nb_steps,
        'eosReached': last == token_ids_config['eos'],
        'isTruncated': truncated,
        'nbLoopBreaks': 1 if loop_broken else 0,
        'loopBreakMs': loop_break_ms,
        'ratioAtCut': ratio_at_cut,
        'encodeMs': encode_ms,
        'decodeMs': decode_ms,
    }


def last_audio_ms(stream, ts_begin):
    timestamps = [token for token in stream if token >= ts_begin]
    if not timestamps:
        return None
    return (timestamps[-1] - ts_begin) * MS_PER_TIMESTAMP


def segments_from_tokens(tokens, token_log_probs, is_loop_broken, ts_begin, eos, tokenizer):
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
        confidence = LOOP_BREAK_CONFIDENCE if loop_tail else math.exp(mean_log_prob)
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
        if token == eos:
            break
        if token >= ts_begin:
            end_ms = (token - ts_begin) * MS_PER_TIMESTAMP
            append(end_ms, False)
            start_ms = end_ms
            continue
        if start_ms is None:
            start_ms = 0
        text_tokens.append(token)
        text_log_probs.append(log_prob)
    append(WINDOW_MS, is_loop_broken)

    return segments


def main():
    token_ids_config = read_token_ids()
    prompt = [token_ids_config['sot'], token_ids_config['fr'], token_ids_config['transcribe']]
    tokenizer = AutoTokenizer.from_pretrained(str(MODEL_DIR))
    runtime = load_runtime()
    encoder = runtime.load_program(ENCODER_PTE).load_method('forward')
    state_program = runtime.load_program(STATE_PTE)
    fill = state_program.load_method('fill_cross_kv')
    step = state_program.load_method('decode_step')

    window_records = json.loads((WINDOWS_DIR / 'windows.json').read_text(encoding='utf-8'))
    durations_ms = {record['window']: record['durationMs'] for record in window_records}

    report = {
        'meta': {
            'encoder': ENCODER_PTE,
            'state': STATE_PTE,
            'cacheLength': CACHE_LENGTH,
            'prompt': prompt,
            'nbMaxGeneratedTokens': CACHE_LENGTH - len(prompt),
            'suppressTokens': token_ids_config['suppress'],
            'guards': {
                'loopReviewTokens': LOOP_REVIEW_TOKENS,
                'loopMinTokens': LOOP_MIN_TOKENS,
                'loopCompressionRatio': LOOP_COMPRESSION_RATIO,
                'loopBreakConfidence': LOOP_BREAK_CONFIDENCE,
            },
            'knownLimitation': {
                'window': 1,
                'reason': 'voice over the jingle — known fixture limitation, exclude from the aggregate',
            },
            'namingNote': (
                'the old 8da8w-v3_* ts_results were named after a disappeared export prefix; '
                'the meaningful "v3" is the 27-window windowing, this reference targets the record v2 pair'
            ),
        },
        'windows': [],
    }

    wavs = sorted(WINDOWS_DIR.glob('window_*.wav'))
    if WINDOW_LIMIT:
        wavs = wavs[:WINDOW_LIMIT]
    for wav_path in wavs:
        window = int(wav_path.stem.split('_')[1])
        started = time.perf_counter()
        samples, _ = sf.read(str(wav_path), dtype='float32')
        # the TS engine pads the tail itself (FixedLengthBuffer.fit)
        waveform = torch.zeros(TARGET_SAMPLES, dtype=torch.float32)
        waveform[:min(len(samples), TARGET_SAMPLES)] = torch.tensor(samples[:TARGET_SAMPLES])

        decoded = decode_window(encoder, fill, step, waveform, prompt, token_ids_config)
        segments = segments_from_tokens(
            decoded['tokenIds'],
            decoded['tokenLogProbs'],
            decoded['nbLoopBreaks'] > 0,
            token_ids_config['tsBegin'],
            token_ids_config['eos'],
            tokenizer,
        )
        text = ' '.join(segment['text'].strip() for segment in segments if segment['text'].strip())
        wall_ms = (time.perf_counter() - started) * 1000
        report['windows'].append({
            'window': window,
            'durationMs': durations_ms[window],
            'text': text,
            'segments': segments,
            **decoded,
            'wallMs': wall_ms,
        })
        mark = f"LOOP cut ratio {decoded['ratioAtCut']:.2f}" if decoded['nbLoopBreaks'] else 'clean'
        print(
            f"[w{window:02d}] {mark} tokens={decoded['nbTokens']} segs={len(segments)} "
            f"encode={decoded['encodeMs'] / 1000:.1f}s decode={decoded['decodeMs'] / 1000:.1f}s "
            f"(total {time.perf_counter() - started:.1f}s)",
            flush=True,
        )

    REPORT_PATH.write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding='utf-8')
    loops = [w for w in report['windows'] if w['nbLoopBreaks']]
    print(f"\n{len(report['windows'])} windows -> {REPORT_PATH}")
    loop_marks = ['w%02d@%sms' % (w['window'], w['loopBreakMs']) for w in loops]
    print('loop breaks:', ', '.join(loop_marks) if loop_marks else 'none')


if __name__ == '__main__':
    main()
