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

sys.path.insert(0, str(Path(__file__).resolve().parent))
sys.path.insert(0, str(Path(__file__).resolve().parent.parent / 'export'))

from generate_mac_reference_v3 import MacReferenceGenerator  # noqa: E402
from mac_reference import MacReferenceReader  # noqa: E402
from whisper_contract import WhisperContract, WhisperPrograms  # noqa: E402
from whisper_reference import ReferenceDecoder  # noqa: E402


class StateValidator:
    REFERENCE_PATH = Path('fixtures-local/mac_reference_v3.json')
    RESULT_PATH = Path('fixtures-local/state_nopolicy_validation.json')
    MAX_LISTED_DIFFS = 10

    def __init__(self) -> None:
        self.window_limit = int(os.environ.get('WINDOW_LIMIT', '0') or 0)

    def compare_window(self, decoded: dict, expected: dict, window: int, wall_s: float) -> dict:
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
        record = {
            'window': window,
            'nbTokensExpected': len(expected['tokenIds']),
            'nbTokensGot': len(got_tokens),
            'nbTokenDiffs': nb_diffs,
            'lengthDiff': length_diff,
            'firstDiffs': diffs[:self.MAX_LISTED_DIFFS],
            'flagsMatch': flags_match,
            'meanLogProbAbsDiff': mean_log_prob_abs_diff,
            'encodeMs': decoded['encodeMs'],
            'decodeMs': decoded['decodeMs'],
            'wallS': wall_s,
        }
        mark = f'{nb_diffs} TOKEN DIFFS' if nb_diffs else 'identical'
        flags = 'flags ok' if flags_match else 'FLAGS DIFFER'
        print(
            f"[w{window:02d}] {mark}, {flags}, ln p mean abs diff {mean_log_prob_abs_diff:.2e} "
            f"(tokens {len(got_tokens)} vs {len(expected['tokenIds'])}, {wall_s:.1f}s)",
            flush=True,
        )
        return record

    def run(self) -> int:
        expected_by_window = MacReferenceReader(self.REFERENCE_PATH).by_window
        token_ids_config = WhisperContract.read_token_ids(WhisperContract.MODEL_DIR)
        decoder = ReferenceDecoder(token_ids_config)
        programs = WhisperPrograms.load(MacReferenceGenerator.ENCODER_PTE, MacReferenceGenerator.STATE_PTE)
        methods = programs.state_method_names
        assert methods == ['decode_step', 'fill_cross_kv'], f'unexpected state methods: {methods}'
        print(f'state: {MacReferenceGenerator.STATE_PTE} methods={methods}', flush=True)

        wavs = WhisperContract.sorted_window_paths(MacReferenceGenerator.WINDOWS_DIR)
        if self.window_limit:
            wavs = wavs[:self.window_limit]

        records = []
        windows_with_token_diffs = 0
        total_token_diffs = 0
        for wav_path in wavs:
            window = WhisperContract.window_number(wav_path)
            expected = expected_by_window[window]
            waveform = WhisperContract.read_window_waveform(wav_path)

            started = time.perf_counter()
            decoded = decoder.decode_window(programs, waveform)
            wall_s = time.perf_counter() - started

            record = self.compare_window(decoded, expected, window, wall_s)
            windows_with_token_diffs += 1 if record['nbTokenDiffs'] else 0
            total_token_diffs += record['nbTokenDiffs']
            records.append(record)

        summary = {
            'meta': {
                'encoder': MacReferenceGenerator.ENCODER_PTE,
                'state': MacReferenceGenerator.STATE_PTE,
                'reference': str(self.REFERENCE_PATH),
                'stateMethods': methods,
            },
            'nbWindows': len(records),
            'windowsWithTokenDiffs': windows_with_token_diffs,
            'totalTokenDiffs': total_token_diffs,
            'windows': records,
        }
        self.RESULT_PATH.write_text(json.dumps(summary, ensure_ascii=False, indent=2), encoding='utf-8')
        print(f"\n{len(records)} windows: {total_token_diffs} token diffs over "
              f"{windows_with_token_diffs} windows -> {self.RESULT_PATH}")
        return 1 if total_token_diffs else 0


if __name__ == '__main__':
    sys.exit(StateValidator().run())
