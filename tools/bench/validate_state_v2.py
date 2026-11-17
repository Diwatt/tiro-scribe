#!/usr/bin/env python3
"""Mac validation of the no-policy v2 state: replay the v3 windows through
decode_step + the reference processors and compare token-by-token against the
record reference (fixtures-local/mac_reference_v3.json). Zero token difference
expected: the decode_step contract and the int8 weights are unchanged — only
decode_step_policy left the bundle (decision 17/11: the token choice lives in
TS TokenRules, never in the exported model).

Read-only against the reference. Result file:
fixtures-local/state_nopolicy_validation.json

Usage:
  pnpm heavy validate-state-v2 40 tools/.venv/bin/python tools/bench/validate_state_v2.py
  WINDOW_LIMIT=2  # smoke run: first N windows only
"""

import json
import os
import sys
import time
from pathlib import Path

import soundfile as sf
import torch

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / 'export'))
sys.path.insert(0, str(Path(__file__).resolve().parent))

from generate_mac_reference_v3 import (  # noqa: E402
    ENCODER_PTE,
    STATE_PTE,
    TARGET_SAMPLES,
    WINDOWS_DIR,
    decode_window,
    read_token_ids,
)
from whisper_decode import load_runtime  # noqa: E402

REFERENCE_PATH = Path('fixtures-local/mac_reference_v3.json')
RESULT_PATH = Path('fixtures-local/state_nopolicy_validation.json')
MAX_LISTED_DIFFS = 10


def main() -> int:
    reference = json.loads(REFERENCE_PATH.read_text(encoding='utf-8'))
    reference_by_window = {record['window']: record for record in reference['windows']}
    token_ids_config = read_token_ids()
    prompt = [token_ids_config['sot'], token_ids_config['fr'], token_ids_config['transcribe']]
    runtime = load_runtime()
    encoder = runtime.load_program(ENCODER_PTE).load_method('forward')
    state_program = runtime.load_program(STATE_PTE)
    methods = sorted(state_program.method_names)
    assert methods == ['decode_step', 'fill_cross_kv'], f'unexpected state methods: {methods}'
    fill = state_program.load_method('fill_cross_kv')
    step = state_program.load_method('decode_step')
    print(f'state: {STATE_PTE} methods={methods}', flush=True)

    wavs = sorted(WINDOWS_DIR.glob('window_*.wav'))
    if os.environ.get('WINDOW_LIMIT'):
        wavs = wavs[: int(os.environ['WINDOW_LIMIT'])]

    records = []
    windows_with_token_diffs = 0
    total_token_diffs = 0
    for wav_path in wavs:
        window = int(wav_path.stem.split('_')[1])
        expected = reference_by_window[window]
        samples, _ = sf.read(str(wav_path), dtype='float32')
        # the TS engine pads the tail itself (FixedLengthBuffer.fit)
        waveform = torch.zeros(TARGET_SAMPLES, dtype=torch.float32)
        waveform[: min(len(samples), TARGET_SAMPLES)] = torch.tensor(samples[:TARGET_SAMPLES])

        started = time.perf_counter()
        decoded = decode_window(encoder, fill, step, waveform, prompt, token_ids_config)
        wall_s = time.perf_counter() - started

        got_tokens = decoded['tokenIds']
        diffs = [
            {'position': index, 'expected': expected['tokenIds'][index], 'got': token}
            for index, token in enumerate(got_tokens)
            if index >= len(expected['tokenIds']) or token != expected['tokenIds'][index]
        ]
        length_diff = len(expected['tokenIds']) - len(got_tokens)
        nb_diffs = len(diffs) + abs(length_diff)
        log_prob_abs_diffs = [
            abs(got - want)
            for index, (got, want) in enumerate(zip(decoded['tokenLogProbs'], expected['tokenLogProbs']))
            if index < len(got_tokens) and index < len(expected['tokenIds'])
        ]
        mean_log_prob_abs_diff = sum(log_prob_abs_diffs) / len(log_prob_abs_diffs) if log_prob_abs_diffs else 0.0
        flags_match = (
            decoded['nbLoopBreaks'] == expected['nbLoopBreaks']
            and decoded['isTruncated'] == expected['isTruncated']
            and decoded['eosReached'] == expected['eosReached']
            and decoded['loopBreakMs'] == expected['loopBreakMs']
        )
        windows_with_token_diffs += 1 if nb_diffs else 0
        total_token_diffs += nb_diffs
        records.append({
            'window': window,
            'nbTokensExpected': len(expected['tokenIds']),
            'nbTokensGot': len(got_tokens),
            'nbTokenDiffs': nb_diffs,
            'lengthDiff': length_diff,
            'firstDiffs': diffs[:MAX_LISTED_DIFFS],
            'flagsMatch': flags_match,
            'meanLogProbAbsDiff': mean_log_prob_abs_diff,
            'encodeMs': decoded['encodeMs'],
            'decodeMs': decoded['decodeMs'],
            'wallS': wall_s,
        })
        mark = f'{nb_diffs} TOKEN DIFFS' if nb_diffs else 'identical'
        flags = 'flags ok' if flags_match else 'FLAGS DIFFER'
        print(
            f"[w{window:02d}] {mark}, {flags}, ln p mean abs diff {mean_log_prob_abs_diff:.2e} "
            f"(tokens {len(got_tokens)} vs {len(expected['tokenIds'])}, {wall_s:.1f}s)",
            flush=True,
        )

    summary = {
        'meta': {
            'encoder': ENCODER_PTE,
            'state': STATE_PTE,
            'reference': str(REFERENCE_PATH),
            'stateMethods': methods,
        },
        'nbWindows': len(records),
        'windowsWithTokenDiffs': windows_with_token_diffs,
        'totalTokenDiffs': total_token_diffs,
        'windows': records,
    }
    RESULT_PATH.write_text(json.dumps(summary, ensure_ascii=False, indent=2), encoding='utf-8')
    print(f"\n{len(records)} windows: {total_token_diffs} token diffs over {windows_with_token_diffs} windows -> {RESULT_PATH}")
    return 1 if total_token_diffs else 0


if __name__ == '__main__':
    sys.exit(main())
