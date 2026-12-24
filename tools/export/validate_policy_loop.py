#!/usr/bin/env python3
"""Mac validation of the in-graph policy (option C) against the reference.

Re-decodes the 27 v3 windows with decode_step_policy — the token choice runs IN
the graph — and compares against fixtures-local/mac_reference_v3.json, which
was generated with decode_step + the reference processors (rule order a′):
  - token ids: STRICT equality, per window, per position;
  - segment confidence: within 1e-4 (the validated project bound);
  - loop breaks, truncation, dated segment bounds: identical.

Run: tools/.venv/bin/python tools/export/validate_policy_loop.py
(heavy: loads the .pte programs and decodes every window — use pnpm heavy).
"""

import sys
from pathlib import Path

import torch
from transformers import AutoTokenizer

sys.path.insert(0, str(Path(__file__).resolve().parent))
sys.path.insert(0, str(Path(__file__).resolve().parent.parent / 'bench'))

from generate_mac_reference_v3 import MacReferenceGenerator  # noqa: E402
from mac_reference import MacReferenceReader  # noqa: E402
from whisper_contract import WhisperContract, WhisperPrograms  # noqa: E402
from whisper_reference import ReferenceDecoder  # noqa: E402


class PolicyChooser:
    """Chooses the next token from the in-graph policy, not the HF processors."""

    def __init__(self, policy, ts_begin: int) -> None:
        self.policy = policy
        self.ts_begin = ts_begin

    def __call__(self, step, token, position, generated, first_step):
        state = torch.tensor(
            WhisperContract.grammar_state(generated, first_step, self.ts_begin), dtype=torch.int64
        )
        token_out, logprob_out = self.policy.execute([*WhisperContract.step_inputs(token, position), state])
        return int(token_out[0]), float(logprob_out[0])


class PolicyLoopValidator:
    REFERENCE_PATH = Path('fixtures-local/mac_reference_v3.json')
    CONFIDENCE_BOUND = 1e-4

    def compare_window(self, decoded: dict, segments: list[dict], expected: dict, window: int,
                       token_diffs: list, problems: list[str], segment_issues: list[str]) -> float:
        max_logprob_gap = 0.0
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
            if gap >= self.CONFIDENCE_BOUND:
                segment_issues.append(f'w{window}: confidence gap {gap:.2e}')
                problems.append(f'segment confidence gap {gap:.2e}')
        return max_logprob_gap

    def run(self) -> None:
        token_ids_config = WhisperContract.read_token_ids(WhisperContract.MODEL_DIR)
        decoder = ReferenceDecoder(token_ids_config)
        tokenizer = AutoTokenizer.from_pretrained(WhisperContract.MODEL_DIR)
        by_window = MacReferenceReader(self.REFERENCE_PATH).by_window

        programs = WhisperPrograms.load(MacReferenceGenerator.ENCODER_PTE, MacReferenceGenerator.STATE_PTE)
        policy = programs.load_state_method('decode_step_policy')
        choose_token = PolicyChooser(policy, token_ids_config['tsBegin'])

        token_diffs: list[tuple[int, int, int, int]] = []
        max_logprob_gap = 0.0
        segment_issues: list[str] = []
        checked = 0
        for wav_path in WhisperContract.sorted_window_paths(MacReferenceGenerator.WINDOWS_DIR):
            window = WhisperContract.window_number(wav_path)
            expected = by_window.get(window)
            if expected is None:
                continue
            waveform = WhisperContract.read_window_waveform(wav_path)

            decoded = decoder.decode_window(programs, waveform, choose_token=choose_token)
            segments = decoder.segments_from_tokens(
                decoded['tokenIds'], decoded['tokenLogProbs'], decoded['nbLoopBreaks'] > 0, tokenizer
            )
            checked += 1
            problems: list[str] = []
            max_logprob_gap = max(
                max_logprob_gap,
                self.compare_window(decoded, segments, expected, window, token_diffs, problems, segment_issues),
            )
            status = 'OK' if not problems else 'DIFF'
            print(f'[w{window:02d}] {status} tokens={decoded["nbTokens"]} (ref {len(expected["tokenIds"])}) '
                  f'encode={decoded["encodeMs"] / 1000:.1f}s decode={decoded["decodeMs"] / 1000:.1f}s', flush=True)
            for problem in problems:
                print(f'         - {problem}', flush=True)

        print(f'\n{checked} windows checked: token diffs={len(token_diffs)}, '
              f'max ln p gap={max_logprob_gap:.2e}, segment issues={len(segment_issues)}')
        if token_diffs or segment_issues or max_logprob_gap >= self.CONFIDENCE_BOUND:
            for diff in token_diffs[:10]:
                print(f'token diff: w{diff[0]:02d}@{diff[1]} reference={diff[2]} graph={diff[3]}')
            raise SystemExit('VALIDATION FAILED')
        print('VALIDATION PASSED: tokens identical to the reference on every window')


if __name__ == '__main__':
    PolicyLoopValidator().run()
