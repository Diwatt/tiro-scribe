#!/usr/bin/env python3
"""Unit tests for the in-graph PolicyHead (option C) against the reference.

Oracle = WhisperDecoder.apply_logit_processors + argmax + exact ln p: the SAME
order validated in (a′) against the HF teacher-forcing references. Every branch
of the timestamp grammar gets a case, plus the three parity traps called out in
docs/execution-stack-whisper.md §5:
  - a suppressed text id that FLIPS the mass gate (it weighs in, never chosen);
  - a suppressed id that is the best text id and is never chosen;
  - a step with a segment open (text side reduced to [eos, ts_begin): EOS stays
    competitive, the timestamps win when their mass dominates).
A wrong rule order (suppressions before the gate, marker weighing in) fails
these tests.

Run: tools/.venv/bin/python tools/export/test_policy_head.py
(no HF model needed: eager tensors only; obsolete since PolicyHead left the
export — kept against the archived in-graph fallback).
"""

import json
import sys
from pathlib import Path

import torch

sys.path.insert(0, str(Path(__file__).resolve().parent))

from whisper_decode import WhisperDecoder  # noqa: E402


class PolicyHeadTest:
    MODEL_DIR = Path('fixtures-local') / 'models' / 'whisper-large-v3-turbo'

    def __init__(self) -> None:
        from export_turbo_pte_v2 import PolicyHead

        generation_config = json.loads((self.MODEL_DIR / 'generation_config.json').read_text(encoding='utf-8'))
        self.vocab_size = json.loads((self.MODEL_DIR / 'config.json').read_text(encoding='utf-8'))['vocab_size']
        self.eos_id = generation_config['eos_token_id']
        self.no_timestamps_id = generation_config['no_timestamps_token_id']
        self.ts_begin = self.no_timestamps_id + 1
        self.max_initial_timestamp_index = generation_config['max_initial_timestamp_index']
        self.suppress_ids = generation_config['suppress_tokens']
        self.head = PolicyHead(
            vocab_size=self.vocab_size,
            suppress_ids=self.suppress_ids,
            begin_suppress_ids=generation_config['begin_suppress_tokens'],
            eos_id=self.eos_id,
            no_timestamps_id=self.no_timestamps_id,
            timestamp_begin_id=self.ts_begin,
            max_initial_timestamp_index=self.max_initial_timestamp_index,
        )
        self.head.eval()

    def oracle(self, logits: torch.Tensor, generated: list[int], first_step: bool, mode: str):
        """Reference token + exact ln p from the logit processors (rule order a′)."""
        processed = WhisperDecoder.apply_logit_processors(
            logits.view(-1).clone(), generated, first_step, mode, self.suppress_ids
        )
        token = int(torch.argmax(processed))
        logprob = processed[token] - torch.logsumexp(processed, dim=0)
        return token, float(logprob)

    @staticmethod
    def state(last_is_ts: int, penult_is_ts: int, last_ts_id: int, first_step: int, mode_ts: int) -> torch.Tensor:
        return torch.tensor([last_is_ts, penult_is_ts, last_ts_id, first_step, mode_ts], dtype=torch.int64)

    def check(self, name: str, logits: torch.Tensor, grammar_state: torch.Tensor, generated: list[int],
              first_step: bool, mode: str, expected_token: int) -> None:
        token_graph, logprob_graph = self.head.apply(logits, grammar_state)
        token_graph = int(token_graph[0])
        logprob_graph = float(logprob_graph[0])
        token_ref, logprob_ref = self.oracle(logits, generated, first_step, mode)
        assert token_graph == token_ref == expected_token, (
            f'{name}: token graph={token_graph} oracle={token_ref} expected={expected_token}'
        )
        # token parity is STRICT; the confidence is a sum over 51,866 fp32 scores whose
        # reduction order differs between the graph path and the oracle path (the oracle
        # carries an intermediate log_softmax for the gate): bound = 1e-4, the validated
        # project tolerance for the confidence (docs/execution-stack-whisper.md §2).
        gap = abs(logprob_graph - logprob_ref)
        assert gap < 1e-4, f'{name}: logprob graph={logprob_graph} oracle={logprob_ref} gap={gap}'
        print(f'[policy-head] {name}: token={token_graph} ln p={logprob_graph:.6f} (oracle gap {gap:.2e}) OK')

    def base_logits(self, seed: int) -> torch.Tensor:
        generator = torch.Generator().manual_seed(seed)
        return torch.randn((1, 1, self.vocab_size), generator=generator) * 2.0

    def inject(self, logits: torch.Tensor, ids_and_scores: dict[int, float]) -> torch.Tensor:
        flat = logits.view(-1).clone()
        for token_id, score in ids_and_scores.items():
            flat[token_id] = score
        return flat.view(1, 1, self.vocab_size)

    def run(self) -> None:
        # 1. normal step (last token is text, no timestamp yet): text [0, ts_begin), ts [ts_begin, end)
        # (ts mass floor from the ~1500-id noise background is ~9.3 nats: keep text clearly above)
        logits = self.inject(self.base_logits(1), {500: 16.0, 50400: 11.0})
        self.check('normal-text-wins', logits, self.state(0, 0, -1, 0, 1), [100, 200], False, 'timestamps', 500)

        # 2. normal step, timestamp side wins on mass (one strong ts vs a lower text max)
        logits = self.inject(self.base_logits(2), {500: 10.0, 50400: 20.0, 50401: 3.0})
        self.check('normal-ts-wins-on-mass', logits, self.state(0, 0, -1, 0, 1), [100, 200], False, 'timestamps', 50400)

        # 3. segment open, EOS competitive: text side is [eos, ts_begin), gate stays text, EOS chosen
        logits = self.inject(self.base_logits(3), {self.eos_id: 40.0, 50395: 20.0, 50396: 0.5})
        self.check('segment-open-eos-wins', logits, self.state(1, 0, 50395, 0, 1), [100, 50395], False, 'timestamps', self.eos_id)

        # 4. segment open, timestamp mass dominates the reduced text side: gate flips to timestamps
        logits = self.inject(self.base_logits(4), {self.eos_id: 12.0, 50395: 20.0, 50396: 0.5})
        self.check('segment-open-ts-flips', logits, self.state(1, 0, 50395, 0, 1), [100, 50395], False, 'timestamps', 50395)

        # 5. two timestamps in a row: segment closed, text only
        logits = self.inject(self.base_logits(5), {1000: 9.0, 50400: 30.0})
        self.check('segment-closed-text-only', logits, self.state(1, 1, 50395, 0, 1), [50380, 50395], False, 'timestamps', 1000)

        # 6. first step: initial timestamps only
        logits = self.inject(self.base_logits(6), {50400: 30.0, 50420: 99.0, 500: 98.0})
        self.check('first-step-initial-ts-window', logits, self.state(0, 0, -1, 1, 1), [], True, 'timestamps', 50400)

        # 7. notimestamps mode: whole vocabulary, suppressions only
        logits = self.inject(self.base_logits(7), {self.no_timestamps_id: 40.0, 500: 12.0})
        self.check('nts-marker-allowed', logits, self.state(0, 0, -1, 0, 0), [100], False, 'notimestamps', self.no_timestamps_id)

        # 8. PARITY TRAP: a suppressed text id flips the mass gate (weighs in, never chosen).
        # Scores are built FROM this draw's ts mass and ts max (no assumption on the noise):
        # suppressed id = lse_ts + 2 opens the gate while it weighs in; best allowed text =
        # max_ts + 1 beats every timestamp once the gate opens but loses it without the
        # suppressed id (max_ts + 1 < lse_ts). Correct order picks the text id, wrong order
        # (suppress before gate) picks the best timestamp: the two orders DISAGREE.
        flat = self.base_logits(8).view(-1).clone()
        lse_ts = float(torch.logsumexp(flat[self.ts_begin:], dim=0))
        max_ts = float(flat[self.ts_begin:].max())
        suppressed_id = 50254
        best_text_id = 600
        flat[suppressed_id] = lse_ts + 2.0
        flat[best_text_id] = max_ts + 1.0
        logits = flat.view(1, 1, self.vocab_size)
        self.check('suppressed-id-flips-gate', logits, self.state(0, 0, -1, 0, 1), [100, 200], False, 'timestamps', best_text_id)

        # 9. PARITY TRAP: suppressed id is the best text id and is never chosen
        logits = self.inject(self.base_logits(9), {50254: 30.0, 700: 14.0, 50400: 0.1})
        self.check('suppressed-best-never-chosen', logits, self.state(0, 0, -1, 0, 1), [100, 200], False, 'timestamps', 700)

        # 10. PARITY TRAP: the no-timestamps marker never weighs in (mode timestamps).
        # Correct: gate on 4.0 text vs ts mass -> ts wins. Wrong (marker in gate):
        # 99.0 would open the text side and the marker itself would be picked.
        logits = self.inject(self.base_logits(10), {self.no_timestamps_id: 99.0, 800: 4.0, 50400: 12.0, 50401: 0.2})
        self.check('marker-never-weighs-in', logits, self.state(0, 0, -1, 0, 1), [100, 200], False, 'timestamps', 50400)

        # 11. tie on two text ids: lowest id wins (torch.argmax first-max semantics)
        logits = self.inject(self.base_logits(11), {4000: 15.0, 3000: 15.0, 50400: 0.1})
        self.check('tie-lowest-id-wins', logits, self.state(0, 0, -1, 0, 1), [100, 200], False, 'timestamps', 3000)

        # 12. time never goes back: [ts_begin, ts_from) forbidden after a closed timestamp
        logits = self.inject(self.base_logits(12), {self.ts_begin: 30.0, 50390: 12.0, 500: 1.0})
        self.check('monotonic-timestamps', logits, self.state(0, 0, 50389, 0, 1), [100, 50389], False, 'timestamps', 50390)

        # export-time assertion: the constant suppress mask never covers the whole vocabulary
        non_suppressed_text = int((self.head.suppress_mask[:self.ts_begin] == False).sum())  # noqa: E712
        assert non_suppressed_text > 0, 'suppress mask covers the whole text side'
        print(f'[policy-head] export assertion: {non_suppressed_text} non-suppressed text ids (eos kept) OK')

        print('[policy-head] ALL CASES PASS')


if __name__ == '__main__':
    PolicyHeadTest().run()
