#!/usr/bin/env python3
"""Export the per-step grammar states (5 scalars) of the 27 v3 segments.

Reads fixtures-local/mac_reference_v3.json (the frozen bench reference, its
own window vocabulary) and writes tools/fixtures/grammar_states_v3.json:
the state decode_step_policy must receive BEFORE each choice, in graph order
[last_is_ts, penult_is_ts, last_ts_id or -1, first_step, timestamps_mode].
The state mirrors HF/TS: with fewer than two generated tokens the penultimate
one counts as a timestamp (a single leading timestamp is a CLOSED segment and
text follows). The Jest test GrammarState verifies the TS computes exactly
these.

Run: fixtures-local/.venv/bin/python tools/fixtures/export_grammar_states.py
"""

import json
from pathlib import Path

FIXTURES = Path('fixtures-local')
REFERENCE = FIXTURES / 'mac_reference_v3.json'
GENERATION_CONFIG = FIXTURES / 'models' / 'whisper-large-v3-turbo' / 'generation_config.json'
OUTPUT = Path('tools') / 'fixtures' / 'grammar_states_v3.json'


def grammar_state(generated: list[int], first_step: bool, ts_begin: int) -> list[int]:
    last_is_ts = 1 if generated and generated[-1] >= ts_begin else 0
    penult_is_ts = 1 if (len(generated) < 2 or generated[-2] >= ts_begin) else 0
    last_ts_id = max((t for t in generated if t >= ts_begin), default=-1)
    return [last_is_ts, penult_is_ts, last_ts_id, 1 if first_step else 0, 1]


def main() -> None:
    ts_begin = json.loads(GENERATION_CONFIG.read_text(encoding='utf-8'))['no_timestamps_token_id'] + 1
    reference = json.loads(REFERENCE.read_text(encoding='utf-8'))

    segments = []
    for record in reference['windows']:
        generated: list[int] = []
        states = []
        for index, token in enumerate(record['tokenIds']):
            states.append(grammar_state(generated, index == 0, ts_begin))
            generated.append(token)
        segments.append({
            'segment': record['window'],
            'tokenIds': record['tokenIds'],
            'states': states,
        })
        print(f"[w{record['window']:02d}] {len(states)} steps, "
              f"first={states[0]}, second={states[1] if len(states) > 1 else '-'}")

    report = {'tsBegin': ts_begin, 'segments': segments}
    OUTPUT.write_text(json.dumps(report, ensure_ascii=False), encoding='utf-8')
    print(f'{len(segments)} segments -> {OUTPUT}')


if __name__ == '__main__':
    main()
