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
added_tokens.json (the TS reads them from the bundle): the contract ids in
WhisperContract must match, the script refuses to run otherwise.

Window 1 is the voice over the jingle — a known limitation of the fixture set.
It is flagged knownLimitation here and the scorer must keep it out of the
aggregate.

"v3" note: the old ts_results files (8da8w-v3_*.json) were named after an
export prefix whose .pte files are gone; the "v3" that still means something
is the windowing (fixtures-local/podcast_windows/v3, 27 windows). This script
regenerates the reference against the record v2 pair.

Usage:
  tools/.venv/bin/python tools/bench/generate_mac_reference_v3.py
  WINDOW_LIMIT=2  # smoke run: first N windows only
  TURBO_ENCODER_PTE / TURBO_STATE_PTE override the pair (default record int8 v2)
Output: fixtures-local/mac_reference_v3.json
"""

import json
import os
import sys
import time
from pathlib import Path

from transformers import AutoTokenizer

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / 'export'))

from whisper_contract import WhisperContract, WhisperPrograms  # noqa: E402
from whisper_reference import ReferenceDecoder  # noqa: E402


class MacReferenceGenerator:
    FIXTURES = Path('fixtures-local')
    ENCODER_PTE = WhisperContract.resolve_program_path('encode', '8da8w-v2')
    STATE_PTE = WhisperContract.resolve_program_path('state', '8da8w-v2')
    WINDOWS_DIR = FIXTURES / 'podcast_windows' / 'v3'
    REPORT_PATH = FIXTURES / 'mac_reference_v3.json'

    def __init__(self) -> None:
        self.window_limit = int(os.environ.get('WINDOW_LIMIT', '0'))

    def build_report_meta(self, decoder: ReferenceDecoder) -> dict:
        return {
            'encoder': self.ENCODER_PTE,
            'state': self.STATE_PTE,
            'cacheLength': WhisperContract.CACHE_LENGTH,
            'prompt': decoder.prompt,
            'nbMaxGeneratedTokens': WhisperContract.CACHE_LENGTH - len(decoder.prompt),
            'suppressTokens': decoder.token_ids_config['suppress'],
            'guards': {
                'loopReviewTokens': ReferenceDecoder.LOOP_REVIEW_TOKENS,
                'loopMinTokens': ReferenceDecoder.LOOP_MIN_TOKENS,
                'loopCompressionRatio': ReferenceDecoder.LOOP_COMPRESSION_RATIO,
                'loopBreakConfidence': ReferenceDecoder.LOOP_BREAK_CONFIDENCE,
            },
            'knownLimitation': {
                'window': 1,
                'reason': 'voice over the jingle — known fixture limitation, exclude from the aggregate',
            },
            'namingNote': (
                'the old 8da8w-v3_* ts_results were named after a disappeared export prefix; '
                'the meaningful "v3" is the 27-window windowing, this reference targets the record v2 pair'
            ),
        }

    def run(self) -> None:
        token_ids_config = WhisperContract.read_token_ids(WhisperContract.MODEL_DIR)
        decoder = ReferenceDecoder(token_ids_config)
        tokenizer = AutoTokenizer.from_pretrained(WhisperContract.MODEL_DIR)
        programs = WhisperPrograms.load(self.ENCODER_PTE, self.STATE_PTE)

        window_records = json.loads((self.WINDOWS_DIR / 'windows.json').read_text(encoding='utf-8'))
        durations_ms = {record['window']: record['durationMs'] for record in window_records}

        report = {'meta': self.build_report_meta(decoder), 'windows': []}

        wavs = WhisperContract.sorted_window_paths(self.WINDOWS_DIR)
        if self.window_limit:
            wavs = wavs[:self.window_limit]
        for wav_path in wavs:
            window = WhisperContract.window_number(wav_path)
            started = time.perf_counter()
            waveform = WhisperContract.read_window_waveform(wav_path)

            decoded = decoder.decode_window(programs, waveform)
            segments = decoder.segments_from_tokens(
                decoded['tokenIds'],
                decoded['tokenLogProbs'],
                decoded['nbLoopBreaks'] > 0,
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

        self.REPORT_PATH.write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding='utf-8')
        loops = [w for w in report['windows'] if w['nbLoopBreaks']]
        print(f"\n{len(report['windows'])} windows -> {self.REPORT_PATH}")
        loop_marks = ['w%02d@%sms' % (w['window'], w['loopBreakMs']) for w in loops]
        print('loop breaks:', ', '.join(loop_marks) if loop_marks else 'none')


if __name__ == '__main__':
    MacReferenceGenerator().run()
