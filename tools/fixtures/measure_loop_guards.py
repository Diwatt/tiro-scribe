#!/usr/bin/env python3
"""Loop-guard audit over the v3 windows — the TS WhisperTranscriber guards.

Replicates the production TS loop 1:1 under the exported .pte pair (single
encode, single fill_cross_kv, one continuous decode with the timestamps
prompt, HF logit processors, memory cap = CACHE_LENGTH - len(prompt)), then
measures the guards on the SAME greedy stream:

  pass guarded — exact TS semantics: at each step top, EOS check first, then
                 stuck_block_length (blocks 2..16, 3x when <= 4 else 2x) or
                 the compression check (last 32 tokens, distinct ratio > 1.35);
                 on trigger the decode STOPS, exactly like production (the
                 rest of the window is lost).
  pass free    — same stream without guards: identical tokens until the
                 guarded stop, then continues to EOS/cap. The delta is exactly
                 the text a trigger loses.

Each window gets the trigger record (guard, block length / ratio, kept text
after the TS trim, lost text, lost audio ms from the timestamp tokens) plus
near-miss statistics of the free stream (max back-to-back repetitions per
block length, max rolling-32 compression ratio) so thresholds can be retuned
from data instead of taste.

Usage:
  fixtures-local/.venv/bin/python fixtures-local/measure_loop_guards.py
  TURBO_ENCODER_PTE / TURBO_STATE_PTE override the variant (default int8 v2,
  the one the device bench validated at 98 %).
Output: fixtures-local/loop_guards_v3_report.json
"""

import json
import os
import sys
from pathlib import Path

import soundfile as sf
import torch
from transformers import AutoTokenizer

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / 'export'))

from whisper_decode import apply_logit_processors, load_runtime  # noqa: E402
from export_turbo_pte_v2 import CACHE_LENGTH  # noqa: E402

FIXTURES = Path('fixtures-local')
ENCODER_PTE = os.environ.get('TURBO_ENCODER_PTE', 'fixtures-local/turbo_encode_xnnpack_8da8w-v2.pte')
STATE_PTE = os.environ.get('TURBO_STATE_PTE', 'fixtures-local/turbo_state_xnnpack_8da8w-v2.pte')
WINDOWS_DIR = FIXTURES / 'podcast_windows' / 'v3'
REPORT_PATH = FIXTURES / 'loop_guards_v3_report.json'
MODEL_DIR = FIXTURES / 'models' / 'whisper-large-v3-turbo'
TARGET_SAMPLES = 16_000 * 30
PROMPT = [50258, 50265, 50360]  # SOT, fr, transcribe — the TS transcribe prompt

SOT = 50258
FR = 50265
TRANSCRIBE = 50360
EOS = 50257
TS_BEGIN = 50365
MS_PER_TIMESTAMP = 20

# The TS guards, verbatim (WhisperTranscriber constants).
SHORT_BLOCK_MAX_LENGTH = 4
SHORT_LOOP_BLOCK_REPETITIONS = 3
LONG_LOOP_BLOCK_REPETITIONS = 2
LOOP_REVIEW_TOKENS = 32
LOOP_COMPRESSION_RATIO = 1.35
SHORT_LOOP_MAX_BLOCK_LENGTH = LOOP_REVIEW_TOKENS // 2


def block_repeats(tail, block_length, repetitions):
    required = block_length * repetitions
    if len(tail) < required:
        return False
    for offset in range(block_length):
        reference = tail[-1 - offset]
        for repetition in range(1, repetitions):
            if tail[-1 - offset - repetition * block_length] != reference:
                return False
    return True


def stuck_block_length(generated):
    for block_length in range(2, SHORT_LOOP_MAX_BLOCK_LENGTH + 1):
        repetitions = (
            SHORT_LOOP_BLOCK_REPETITIONS
            if block_length <= SHORT_BLOCK_MAX_LENGTH
            else LONG_LOOP_BLOCK_REPETITIONS
        )
        if block_repeats(generated, block_length, repetitions):
            return block_length
    return None


def compression_ratio(generated):
    recent = generated[-LOOP_REVIEW_TOKENS:]
    if len(recent) < LOOP_REVIEW_TOKENS:
        return None
    return len(recent) / len(set(recent))


def cut_repeated_block(tokens, stuck_block_length_value):
    """The TS cutRepeatedBlock: keep one occurrence of the stuck block."""
    if stuck_block_length_value is None:
        return list(tokens)
    repetitions = (
        SHORT_LOOP_BLOCK_REPETITIONS
        if stuck_block_length_value <= SHORT_BLOCK_MAX_LENGTH
        else LONG_LOOP_BLOCK_REPETITIONS
    )
    dropped = stuck_block_length_value * (repetitions - 1)
    return list(tokens[:-dropped]) if dropped else list(tokens)


def step_token(step, token, position):
    write_mask = torch.zeros(CACHE_LENGTH)
    write_mask[position] = 1.0
    active_mask = torch.zeros(CACHE_LENGTH)
    active_mask[:position + 1] = 1.0
    current = torch.tensor([[token]], dtype=torch.int64)
    position_tensor = torch.tensor([[position]], dtype=torch.int64)
    return step.execute([current, position_tensor, write_mask, active_mask])[0].flatten()


def run_pass(encoder, fill, step, waveform, suppress_ids, guarded):
    """The TS generateTokens: one encode, one fill, prompt priming, one loop."""
    encodings = encoder.execute([waveform, torch.tensor([0], dtype=torch.int64)])[0]
    fill.execute([encodings])

    nb_max_generated = CACHE_LENGTH - len(PROMPT)
    generated = []
    position = 0
    last = None
    for prompt_position in range(len(PROMPT)):
        logits = step_token(step, PROMPT[prompt_position], position)
        position += 1
        if prompt_position + 1 < len(PROMPT):
            continue
        logits = apply_logit_processors(logits, generated, True, 'timestamps', suppress_ids)
        last = int(logits.argmax())
        generated.append(last)

    trigger = None
    while len(generated) < nb_max_generated:
        if last == EOS:
            break
        stuck = stuck_block_length(generated)
        ratio = compression_ratio(generated)
        ratio_fires = ratio is not None and ratio > LOOP_COMPRESSION_RATIO
        if guarded and (stuck is not None or ratio_fires):
            trigger = {
                'guard': 'block' if stuck is not None else 'compression',
                'blockLength': stuck,
                'ratio': ratio,
                'step': len(generated),
            }
            break
        logits = step_token(step, last, position)
        position += 1
        logits = apply_logit_processors(logits, generated, False, 'timestamps', suppress_ids)
        last = int(logits.argmax())
        generated.append(last)

    return generated, trigger


def max_repetitions_by_block_length(stream):
    """Max back-to-back repetitions of the same block observed at any stream
    end, per block length — the near-miss distribution for threshold tuning."""
    stats = {}
    for block_length in range(2, SHORT_LOOP_MAX_BLOCK_LENGTH + 1):
        threshold = (
            SHORT_LOOP_BLOCK_REPETITIONS
            if block_length <= SHORT_BLOCK_MAX_LENGTH
            else LONG_LOOP_BLOCK_REPETITIONS
        )
        best = 0
        for end in range(block_length, len(stream) + 1):
            count = 1
            while True:
                required = block_length * (count + 1)
                if end < required:
                    break
                reference = stream[end - block_length:end]
                previous = stream[end - required:end - block_length * count]
                if previous != reference:
                    break
                count += 1
            best = max(best, count)
        stats[str(block_length)] = {
            'maxRepetitions': best,
            'firesAtCurrentThreshold': best >= threshold,
        }
    return stats


def max_compression_ratio(stream):
    best = None
    for end in range(LOOP_REVIEW_TOKENS, len(stream) + 1):
        recent = stream[end - LOOP_REVIEW_TOKENS:end]
        ratio = len(recent) / len(set(recent))
        best = ratio if best is None else max(best, ratio)
    return best


def last_audio_ms(stream):
    timestamps = [token for token in stream if token >= TS_BEGIN]
    if not timestamps:
        return None
    return (timestamps[-1] - TS_BEGIN) * MS_PER_TIMESTAMP


def main():
    suppress_ids = list(
        json.loads((MODEL_DIR / 'generation_config.json').read_text(encoding='utf-8'))['suppress_tokens']
    )
    tokenizer = AutoTokenizer.from_pretrained(str(MODEL_DIR))
    runtime = load_runtime()
    encoder = runtime.load_program(ENCODER_PTE).load_method('forward')
    state_program = runtime.load_program(STATE_PTE)
    fill = state_program.load_method('fill_cross_kv')
    step = state_program.load_method('decode_step')

    window_records = json.loads((WINDOWS_DIR / 'windows.json').read_text(encoding='utf-8'))
    durations_ms = {record['window']: record['durationMs'] for record in window_records}

    report = []
    for wav_path in sorted(WINDOWS_DIR.glob('window_*.wav')):
        window = int(wav_path.stem.split('_')[1])
        samples, _ = sf.read(str(wav_path), dtype='float32')
        # the TS engine pads the tail itself (FixedLengthBuffer.fit)
        waveform = torch.zeros(TARGET_SAMPLES, dtype=torch.float32)
        waveform[:min(len(samples), TARGET_SAMPLES)] = torch.tensor(samples[:TARGET_SAMPLES])

        guarded, trigger = run_pass(encoder, fill, step, waveform, suppress_ids, guarded=True)
        free, free_trigger = run_pass(encoder, fill, step, waveform, suppress_ids, guarded=False)
        assert free_trigger is None, 'free pass must never trigger'
        assert free[:len(guarded)] == guarded, f'window {window}: guarded stream diverged from the free one'

        kept_tokens = cut_repeated_block(guarded, trigger['blockLength']) if trigger else guarded
        lost_ids = free[len(guarded):] if trigger else []
        report.append({
            'window': window,
            'durationMs': durations_ms[window],
            'trigger': trigger,
            'nbTokensGuarded': len(guarded),
            'nbTokensFree': len(free),
            'keptText': tokenizer.decode([token for token in kept_tokens if token != EOS], skip_special_tokens=True).strip(),
            'lostText': tokenizer.decode(lost_ids, skip_special_tokens=True).strip(),
            'guardedAudioMs': last_audio_ms(guarded),
            'freeAudioMs': last_audio_ms(free),
            'nearMiss': {
                'maxRepetitionsByBlockLength': max_repetitions_by_block_length(free),
                'maxCompressionRatio': max_compression_ratio(free),
            },
        })
        mark = f"TRIGGER {trigger['guard']}" if trigger else 'clean'
        print(f"[w{window:02d}] {mark} guarded={len(guarded)} free={len(free)} tokens")

    (REPORT_PATH).write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding='utf-8')

    triggers = [record for record in report if record['trigger']]
    print(f"\n{len(triggers)} triggers / {len(report)} windows — report: {REPORT_PATH}")
    for record in triggers:
        trigger = record['trigger']
        detail = (
            f"block {trigger['blockLength']}"
            if trigger['guard'] == 'block'
            else f"ratio {trigger['ratio']:.2f}"
        )
        print(f"  w{record['window']:02d} {trigger['guard']} ({detail}) at step {trigger['step']}")
        print(f"    kept: {record['keptText'][:160]}")
        if record['lostText']:
            print(f"    LOST: {record['lostText'][:160]}")


if __name__ == '__main__':
    main()
