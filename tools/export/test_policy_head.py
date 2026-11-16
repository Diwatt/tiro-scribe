#!/usr/bin/env python3
"""Unit tests for the in-graph PolicyHead (option C) against the reference.

Oracle = whisper_decode.apply_logit_processors + argmax + exact ln p: the SAME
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
(no HF model needed: eager tensors only)."""

import json
import os
import sys

import torch

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from export_turbo_pte_v2 import PolicyHead
from whisper_decode import apply_logit_processors

MODEL_DIR = os.path.join('fixtures-local', 'models', 'whisper-large-v3-turbo')

with open(os.path.join(MODEL_DIR, 'generation_config.json'), encoding='utf-8') as handle:
    GENERATION_CONFIG = json.load(handle)
with open(os.path.join(MODEL_DIR, 'config.json'), encoding='utf-8') as handle:
    VOCAB_SIZE = json.load(handle)['vocab_size']

EOS_ID = GENERATION_CONFIG['eos_token_id']
NO_TIMESTAMPS_ID = GENERATION_CONFIG['no_timestamps_token_id']
TS_BEGIN = NO_TIMESTAMPS_ID + 1
MAX_INITIAL_TIMESTAMP_INDEX = GENERATION_CONFIG['max_initial_timestamp_index']
SUPPRESS_IDS = GENERATION_CONFIG['suppress_tokens']
BEGIN_SUPPRESS_IDS = GENERATION_CONFIG['begin_suppress_tokens']

HEAD = PolicyHead(
    vocab_size=VOCAB_SIZE,
    suppress_ids=SUPPRESS_IDS,
    begin_suppress_ids=BEGIN_SUPPRESS_IDS,
    eos_id=EOS_ID,
    no_timestamps_id=NO_TIMESTAMPS_ID,
    timestamp_begin_id=TS_BEGIN,
    max_initial_timestamp_index=MAX_INITIAL_TIMESTAMP_INDEX,
)
HEAD.eval()


def oracle(logits: torch.Tensor, generated: list[int], first_step: bool, mode: str):
    """Reference token + exact ln p from apply_logit_processors (rule order a′)."""
    processed = apply_logit_processors(logits.view(-1).clone(), generated, first_step, mode, SUPPRESS_IDS)
    token = int(torch.argmax(processed))
    logprob = processed[token] - torch.logsumexp(processed, dim=0)
    return token, float(logprob)


def state(last_is_ts: int, penult_is_ts: int, last_ts_id: int, first_step: int, mode_ts: int) -> torch.Tensor:
    return torch.tensor([last_is_ts, penult_is_ts, last_ts_id, first_step, mode_ts], dtype=torch.int64)


def check(name: str, logits: torch.Tensor, grammar_state: torch.Tensor, generated: list[int], first_step: bool, mode: str, expected_token: int) -> None:
    token_graph, logprob_graph = HEAD.apply(logits, grammar_state)
    token_graph = int(token_graph[0])
    logprob_graph = float(logprob_graph[0])
    token_ref, logprob_ref = oracle(logits, generated, first_step, mode)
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


def base_logits(seed: int) -> torch.Tensor:
    generator = torch.Generator().manual_seed(seed)
    return torch.randn((1, 1, VOCAB_SIZE), generator=generator) * 2.0


def inject(logits: torch.Tensor, ids_and_scores: dict[int, float]) -> torch.Tensor:
    flat = logits.view(-1).clone()
    for token_id, score in ids_and_scores.items():
        flat[token_id] = score
    return flat.view(1, 1, VOCAB_SIZE)


# 1. normal step (last token is text, no timestamp yet): text [0, ts_begin), ts [ts_begin, end)
# (ts mass floor from the ~1500-id noise background is ~9.3 nats: keep text clearly above)
logits = inject(base_logits(1), {500: 16.0, 50400: 11.0})
check('normal-text-wins', logits, state(0, 0, -1, 0, 1), [100, 200], False, 'timestamps', 500)

# 2. normal step, timestamp side wins on mass (one strong ts vs a lower text max)
logits = inject(base_logits(2), {500: 10.0, 50400: 20.0, 50401: 3.0})
check('normal-ts-wins-on-mass', logits, state(0, 0, -1, 0, 1), [100, 200], False, 'timestamps', 50400)

# 3. segment open, EOS competitive: text side is [eos, ts_begin), gate stays text, EOS chosen
logits = inject(base_logits(3), {EOS_ID: 40.0, 50395: 20.0, 50396: 0.5})
check('segment-open-eos-wins', logits, state(1, 0, 50395, 0, 1), [100, 50395], False, 'timestamps', EOS_ID)

# 4. segment open, timestamp mass dominates the reduced text side: gate flips to timestamps
logits = inject(base_logits(4), {EOS_ID: 12.0, 50395: 20.0, 50396: 0.5})
check('segment-open-ts-flips', logits, state(1, 0, 50395, 0, 1), [100, 50395], False, 'timestamps', 50395)

# 5. two timestamps in a row: segment closed, text only
logits = inject(base_logits(5), {1000: 9.0, 50400: 30.0})
check('segment-closed-text-only', logits, state(1, 1, 50395, 0, 1), [50380, 50395], False, 'timestamps', 1000)

# 6. first step: initial timestamps only
logits = inject(base_logits(6), {50400: 30.0, 50420: 99.0, 500: 98.0})
check('first-step-initial-ts-window', logits, state(0, 0, -1, 1, 1), [], True, 'timestamps', 50400)

# 7. notimestamps mode: whole vocabulary, suppressions only
logits = inject(base_logits(7), {NO_TIMESTAMPS_ID: 40.0, 500: 12.0})
check('nts-marker-allowed', logits, state(0, 0, -1, 0, 0), [100], False, 'notimestamps', NO_TIMESTAMPS_ID)

# 8. PARITY TRAP: a suppressed text id flips the mass gate (weighs in, never chosen).
# Scores are built FROM this draw's ts mass and ts max (no assumption on the noise):
# suppressed id = lse_ts + 2 opens the gate while it weighs in; best allowed text =
# max_ts + 1 beats every timestamp once the gate opens but loses it without the
# suppressed id (max_ts + 1 < lse_ts). Correct order picks the text id, wrong order
# (suppress before gate) picks the best timestamp: the two orders DISAGREE.
flat = base_logits(8).view(-1).clone()
lse_ts = float(torch.logsumexp(flat[TS_BEGIN:], dim=0))
max_ts = float(flat[TS_BEGIN:].max())
suppressed_id = 50254
best_text_id = 600
flat[suppressed_id] = lse_ts + 2.0
flat[best_text_id] = max_ts + 1.0
logits = flat.view(1, 1, VOCAB_SIZE)
check('suppressed-id-flips-gate', logits, state(0, 0, -1, 0, 1), [100, 200], False, 'timestamps', best_text_id)

# 9. PARITY TRAP: suppressed id is the best text id and is never chosen
logits = inject(base_logits(9), {50254: 30.0, 700: 14.0, 50400: 0.1})
check('suppressed-best-never-chosen', logits, state(0, 0, -1, 0, 1), [100, 200], False, 'timestamps', 700)

# 10. PARITY TRAP: the no-timestamps marker never weighs in (mode timestamps).
# Correct: gate on 4.0 text vs ts mass -> ts wins. Wrong (marker in gate):
# 99.0 would open the text side and the marker itself would be picked.
logits = inject(base_logits(10), {NO_TIMESTAMPS_ID: 99.0, 800: 4.0, 50400: 12.0, 50401: 0.2})
check('marker-never-weighs-in', logits, state(0, 0, -1, 0, 1), [100, 200], False, 'timestamps', 50400)

# 11. tie on two text ids: lowest id wins (torch.argmax first-max semantics)
logits = inject(base_logits(11), {4000: 15.0, 3000: 15.0, 50400: 0.1})
check('tie-lowest-id-wins', logits, state(0, 0, -1, 0, 1), [100, 200], False, 'timestamps', 3000)

# 12. time never goes back: [ts_begin, ts_from) forbidden after a closed timestamp
logits = inject(base_logits(12), {50365: 30.0, 50390: 12.0, 500: 1.0})
check('monotonic-timestamps', logits, state(0, 0, 50389, 0, 1), [100, 50389], False, 'timestamps', 50390)

# export-time assertion: the constant suppress mask never covers the whole vocabulary
non_suppressed_text = int((HEAD.suppress_mask[:TS_BEGIN] == False).sum())  # noqa: E712
assert non_suppressed_text > 0, 'suppress mask covers the whole text side'
print(f'[policy-head] export assertion: {non_suppressed_text} non-suppressed text ids (eos kept) OK')

print('[policy-head] ALL CASES PASS')
