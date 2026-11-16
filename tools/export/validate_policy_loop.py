#!/usr/bin/env python3
"""Mac validation of the in-graph policy (option C) against the reference.

Re-decodes the 27 v3 windows with decode_step_policy — the token choice runs IN
the graph — and compares against fixtures-local/mac_reference_v3.json, which
was generated with decode_step + the reference processors (rule order a′):
  - token ids: STRICT equality, per window, per position;
  - segment confidence: within 1e-4 (the validated project bound);
  - loop breaks, truncation, dated segment bounds: identical.

Run: fixtures-local/.venv/bin/python fixtures-local/validate_policy_loop.py
(heavy: loads the .pte programs and decodes every window — use pnpm heavy).
"""

import json
import sys
import time
from pathlib import Path

import soundfile as sf
import torch
from transformers import AutoTokenizer

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / 'bench'))

from generate_mac_reference_v3 import (  # noqa: E402
    CACHE_LENGTH,
    ENCODER_PTE,
    MODEL_DIR,
    STATE_PTE,
    TARGET_SAMPLES,
    WINDOWS_DIR,
    cut_repeated_pattern,
    is_stuck_loop,
    last_audio_ms,
    load_runtime,
    read_token_ids,
    segments_from_tokens,
)

REFERENCE_PATH = Path('fixtures-local') / 'mac_reference_v3.json'
CONFIDENCE_BOUND = 1e-4


def grammar_state(generated: list[int], first_step: bool, ts_begin: int) -> torch.Tensor:
    # EXACTLY the TS/HF state: with fewer than two generated tokens the
    # penultimate one counts as a timestamp (HF len < 2 or generated[-2]),
    # so a single leading timestamp reads as a CLOSED segment and text follows.
    if generated:
        last_is_ts = 1 if generated[-1] >= ts_begin else 0
        penult_is_ts = 1 if (len(generated) < 2 or generated[-2] >= ts_begin) else 0
        last_ts_id = max((t for t in generated if t >= ts_begin), default=-1)
    else:
        last_is_ts = penult_is_ts = 0
        last_ts_id = -1
    return torch.tensor([last_is_ts, penult_is_ts, last_ts_id, 1 if first_step else 0, 1], dtype=torch.int64)


def policy_step(policy, token: int, position: int, generated: list[int], first_step: bool, ts_begin: int):
    write_mask = torch.zeros(CACHE_LENGTH)
    write_mask[position] = 1.0
    active_mask = torch.zeros(CACHE_LENGTH)
    active_mask[:position + 1] = 1.0
    current = torch.tensor([[token]], dtype=torch.int64)
    position_tensor = torch.tensor([[position]], dtype=torch.int64)
    state = grammar_state(generated, first_step, ts_begin)
    token_out, logprob_out = policy.execute([current, position_tensor, write_mask, active_mask, state])
    return int(token_out[0]), float(logprob_out[0])


def plain_step(step, token: int, position: int) -> None:
    write_mask = torch.zeros(CACHE_LENGTH)
    write_mask[position] = 1.0
    active_mask = torch.zeros(CACHE_LENGTH)
    active_mask[:position + 1] = 1.0
    step.execute([
        torch.tensor([[token]], dtype=torch.int64),
        torch.tensor([[position]], dtype=torch.int64),
        write_mask,
        active_mask,
    ])


def decode_window_policy(encoder, fill, policy, step, waveform: torch.Tensor, prompt: list[int],
                         token_ids_config: dict) -> dict:
    """decode_window with the token choice read from the graph instead of the
    reference processors: same guards, same loop, same priming order."""
    ts_begin = token_ids_config['tsBegin']
    eos = token_ids_config['eos']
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
        if prompt_position + 1 < len(prompt):
            plain_step(step, prompt[prompt_position], position)  # priming: no choice yet
        else:
            last, logprob = policy_step(policy, prompt[prompt_position], position, generated, True, ts_begin)
            generated.append(last)
            generated_log_probs.append(logprob)
        position += 1
        nb_steps += 1

    loop_broken = False
    ratio_at_cut = None
    loop_break_ms = None
    truncated = False
    while len(generated) < nb_max_generated:
        if last == eos:
            break
        stuck, ratio = is_stuck_loop(generated)
        if stuck:
            loop_break_ms = last_audio_ms(generated, ts_begin)
            generated, generated_log_probs = cut_repeated_pattern(generated, generated_log_probs)
            loop_broken = True
            ratio_at_cut = ratio
            truncated = True
            break
        last, logprob = policy_step(policy, last, position, generated, False, ts_begin)
        position += 1
        nb_steps += 1
        generated.append(last)
        generated_log_probs.append(logprob)
    else:
        truncated = len(generated) >= nb_max_generated

    decode_ms = (time.perf_counter() - decode_started) * 1000
    return {
        'tokenIds': generated,
        'tokenLogProbs': generated_log_probs,
        'nbTokens': len(generated),
        'nbDecodeSteps': nb_steps,
        'eosReached': last == eos,
        'isTruncated': truncated,
        'nbLoopBreaks': 1 if loop_broken else 0,
        'loopBreakMs': loop_break_ms,
        'ratioAtCut': ratio_at_cut,
        'encodeMs': encode_ms,
        'decodeMs': decode_ms,
    }


def main() -> None:
    token_ids_config = read_token_ids()
    prompt = [token_ids_config['sot'], token_ids_config['fr'], token_ids_config['transcribe']]
    tokenizer = AutoTokenizer.from_pretrained(str(MODEL_DIR))
    reference = json.loads(REFERENCE_PATH.read_text(encoding='utf-8'))
    by_window = {record['window']: record for record in reference['windows']}

    runtime = load_runtime()
    encoder = runtime.load_program(ENCODER_PTE).load_method('forward')
    state_program = runtime.load_program(STATE_PTE)
    fill = state_program.load_method('fill_cross_kv')
    policy = state_program.load_method('decode_step_policy')
    step = state_program.load_method('decode_step')

    token_diffs: list[tuple[int, int, int, int]] = []
    max_logprob_gap = 0.0
    segment_issues: list[str] = []
    checked = 0
    wavs = sorted(WINDOWS_DIR.glob('window_*.wav'))
    for wav_path in wavs:
        window = int(wav_path.stem.split('_')[1])
        expected = by_window.get(window)
        if expected is None:
            continue
        samples, _ = sf.read(str(wav_path), dtype='float32')
        waveform = torch.zeros(TARGET_SAMPLES, dtype=torch.float32)
        waveform[:min(len(samples), TARGET_SAMPLES)] = torch.tensor(samples[:TARGET_SAMPLES])

        decoded = decode_window_policy(encoder, fill, policy, step, waveform, prompt, token_ids_config)
        segments = segments_from_tokens(
            decoded['tokenIds'], decoded['tokenLogProbs'], decoded['nbLoopBreaks'] > 0,
            token_ids_config['tsBegin'], token_ids_config['eos'], tokenizer,
        )
        checked += 1
        problems: list[str] = []
        if len(decoded['tokenIds']) != len(expected['tokenIds']):
            problems.append(f'length {len(decoded["tokenIds"])} vs reference {len(expected["tokenIds"])}')
        for position, (got, want) in enumerate(zip(decoded['tokenIds'], expected['tokenIds'])):
            if got != want:
                token_diffs.append((window, position, want, got))
                if len(token_diffs) <= 10:
                    problems.append(f'token @{position}: reference {want} -> graph {got}')
        for got_logprob, want_logprob in zip(decoded['tokenLogProbs'], expected['tokenLogProbs']):
            max_logprob_gap = max(max_logprob_gap, abs(got_logprob - want_logprob))
        if decoded['nbLoopBreaks'] != expected['nbLoopBreaks']:
            problems.append(f'loop breaks {decoded["nbLoopBreaks"]} vs reference {expected["nbLoopBreaks"]}')
        if decoded['isTruncated'] != expected['isTruncated']:
            problems.append(f'truncated {decoded["isTruncated"]} vs reference {expected["isTruncated"]}')
        if len(segments) != len(expected['segments']):
            problems.append(f'segment count {len(segments)} vs reference {len(expected["segments"])}')
        for got_segment, want_segment in zip(segments, expected['segments']):
            if abs(got_segment['startMs'] - want_segment['startMs']) > 1e-6 \
                    or abs(got_segment['endMs'] - want_segment['endMs']) > 1e-6:
                segment_issues.append(f'w{window}: bounds differ')
                problems.append('segment bounds differ')
                break
            gap = abs(got_segment['confidence'] - want_segment['confidence'])
            if gap >= CONFIDENCE_BOUND:
                segment_issues.append(f'w{window}: confidence gap {gap:.2e}')
                problems.append(f'segment confidence gap {gap:.2e}')
        status = 'OK' if not problems else 'DIFF'
        print(f'[w{window:02d}] {status} tokens={decoded["nbTokens"]} (ref {len(expected["tokenIds"])}) '
              f'encode={decoded["encodeMs"] / 1000:.1f}s decode={decoded["decodeMs"] / 1000:.1f}s', flush=True)
        for problem in problems:
            print(f'         - {problem}', flush=True)

    print(f'\n{checked} windows checked: token diffs={len(token_diffs)}, '
          f'max ln p gap={max_logprob_gap:.2e}, segment issues={len(segment_issues)}')
    if token_diffs or segment_issues or max_logprob_gap >= CONFIDENCE_BOUND:
        for diff in token_diffs[:10]:
            print(f'token diff: w{diff[0]:02d}@{diff[1]} reference={diff[2]} graph={diff[3]}')
        raise SystemExit('VALIDATION FAILED')
    print('VALIDATION PASSED: tokens identical to the reference on every window')


if __name__ == '__main__':
    main()
