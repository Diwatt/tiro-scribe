#!/usr/bin/env python3
"""Score the device free-decode archive against the regenerated Mac reference.

Per window (execution order from the device archive):
  WER       device text vs Mac text (ref = Mac, hyp = device), words normalized
            by TextNormalization (same rules as every WER in this project);
  tokens    normalized edit-distance similarity of the two token streams
            (1.0 = identical stream), when both sides carry tokenIds;
  timing    device RTF / encode / decode / wall, Mac decode for comparison.

Window 1 (voice over the jingle) is a known limitation: it shows in its own
section and never enters the aggregate — the exclusion comes from the
reference's meta.knownLimitation, not from this script.

Loop cuts are listed side by side (count + cut position) so a device-only cut
or a lost cut is obvious.

Usage:
  tools/.venv/bin/python tools/bench/score_free_decode_v3.py [archive.json]
  # default fixtures-local/free_decode_v3_results.json
Output: console report + fixtures-local/free_decode_v3_score.json
"""

import json
import statistics
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

from bench_metrics import BenchMetrics  # noqa: E402
from mac_reference import MacReferenceReader  # noqa: E402
from word_error_rate import WordErrorRate  # noqa: E402


class FreeDecodeScorer:
    FIXTURES = Path('fixtures-local')
    REFERENCE_PATH = FIXTURES / 'mac_reference_v3.json'
    SCORE_PATH = FIXTURES / 'free_decode_v3_score.json'
    METRICS_PATH = FIXTURES / 'free_decode_v3_score.metrics.jsonl'

    def __init__(self, archive_path=None) -> None:
        self.archive_path = (
            Path(archive_path) if archive_path else self.FIXTURES / 'free_decode_v3_results.json'
        )

    @staticmethod
    def token_similarity(first: list[int], second: list[int]) -> float | None:
        if not first and not second:
            return None
        ceiling = max(len(first), len(second))
        distance = WordErrorRate.edit_distance([str(token) for token in first], [str(token) for token in second])
        return 1 - distance / ceiling

    @staticmethod
    def prefix_match(first: list[int], second: list[int]) -> int:
        matched = 0
        for left, right in zip(first, second):
            if left != right:
                break
            matched += 1
        return matched

    def build_row(self, device: dict, mac: dict, window: int) -> dict:
        return {
            'window': window,
            'wer': WordErrorRate.wer(mac['text'], device['text']),
            'tokenSimilarity': self.token_similarity(device.get('tokenIds', []), mac.get('tokenIds', [])),
            'nbTokensPrefixMatched': self.prefix_match(device.get('tokenIds', []), mac.get('tokenIds', []))
            if device.get('tokenIds') is not None and mac.get('tokenIds') is not None
            else None,
            'nbTokensDevice': len(device.get('tokenIds', [])) or device['nbGeneratedTokens'],
            'nbTokensMac': len(mac.get('tokenIds', [])) or mac['nbTokens'],
            'deviceLoopBreaks': device['nbLoopBreaks'],
            'deviceLoopBreakMs': device['loopBreakMs'],
            'macLoopBreaks': mac['nbLoopBreaks'],
            'macLoopBreakMs': mac['loopBreakMs'],
            'rtf': device['realTimeFactor'],
            'encodeMs': device['encodeMs'],
            'decodeMs': device['decodeMs'],
            'wallMs': device['wallMs'],
            'macDecodeMs': mac['decodeMs'],
            'isTruncated': device['isTruncated'],
        }

    def print_report(self, score: dict, rows: list[dict], aggregate: list[dict], excluded_rows: list[dict],
                     reference: MacReferenceReader) -> None:
        excluded = reference.excluded_window
        print(f"device: {score['identity']} — archive: {self.archive_path.name}")
        print(f"reference: {self.REFERENCE_PATH.name} (Mac)\n")
        header = (
            f"{'win':>4} {'WER':>7} {'tokSim':>7} {'pref':>5} {'tok d/m':>9} "
            f"{'RTF':>6} {'enc ms':>7} {'dec ms':>7} {'Mac dec':>8} {'loops d/m':>12}"
        )
        print(header)
        for row in rows:
            mark = ' *EXCL*' if row['window'] == excluded else ''
            wer_text = '-' if row['wer'] is None else f"{row['wer']:.3f}"
            sim_text = '-' if row['tokenSimilarity'] is None else f"{row['tokenSimilarity']:.4f}"
            prefix_text = '-' if row['nbTokensPrefixMatched'] is None else str(row['nbTokensPrefixMatched'])
            loops = f"{row['deviceLoopBreaks']}/{row['macLoopBreaks']}"
            print(
                f"w{row['window']:02d} {wer_text:>7} {sim_text:>7} {prefix_text:>5} "
                f"{row['nbTokensDevice']:>4}/{row['nbTokensMac']:<4} "
                f"{row['rtf']:>6.3f} {row['encodeMs']:>7.0f} {row['decodeMs']:>7.0f} "
                f"{row['macDecodeMs']:>8.0f} {loops:>12}{mark}"
            )

        aggregate_wer = score['aggregate']['werMean']
        aggregate_sim = score['aggregate']['tokenSimilarityMean']
        print(f"\nAGGREGATE over {len(aggregate)} windows (window {excluded} excluded):")
        print(f"  WER mean {aggregate_wer:.4f} — max {score['aggregate']['werMax']:.4f}")
        print(f"  token similarity mean {aggregate_sim:.4f}")
        print(
            f"  RTF mean {score['aggregate']['rtfMean']:.3f} — encode "
            f"{score['aggregate']['encodeMsTotal'] / 1000:.1f}s, decode {score['aggregate']['decodeMsTotal'] / 1000:.1f}s, "
            f"wall {score['aggregate']['wallMsTotal'] / 1000:.1f}s"
        )

        if excluded_rows:
            row = excluded_rows[0]
            print(f"\nWINDOW {excluded} — known limitation ({reference.excluded_reason}):")
            print(f"  WER {row['wer'] if row['wer'] is not None else '-'} — token similarity {row['tokenSimilarity']}")

        loop_rows = [row for row in rows if row['deviceLoopBreaks'] or row['macLoopBreaks']]
        print(f"\nLoop cuts ({len(loop_rows)} window(s)):")
        for row in loop_rows:
            print(
                f"  w{row['window']:02d}: device {row['deviceLoopBreaks']} cut@{row['deviceLoopBreakMs']}ms — "
                f"Mac {row['macLoopBreaks']} cut@{row['macLoopBreakMs']}ms"
            )

    def write_metrics(self, score: dict, rows: list[dict]) -> None:
        # The same numbers in the standard bench-metrics-v1 format: one JSON line
        # per measurement, so cross-run comparisons are plain DuckDB queries.
        run_id = self.archive_path.stem
        events = []
        for row in rows:
            labels = {'segment': row['window']}
            if row['wer'] is not None:
                events.append(BenchMetrics.event(run_id, 'segment_wer', row['wer'], 'ratio', labels))
            if row['tokenSimilarity'] is not None:
                events.append(
                    BenchMetrics.event(run_id, 'segment_token_similarity', row['tokenSimilarity'], 'ratio', labels)
                )
            events.append(BenchMetrics.event(run_id, 'segment_encode_ms', row['encodeMs'], 'ms', labels))
            events.append(BenchMetrics.event(run_id, 'segment_decode_ms', row['decodeMs'], 'ms', labels))
            events.append(BenchMetrics.event(run_id, 'segment_wall_ms', row['wallMs'], 'ms', labels))
        events.append(BenchMetrics.event(run_id, 'aggregate_wer', score['aggregate']['werMean'], 'ratio'))
        events.append(
            BenchMetrics.event(run_id, 'aggregate_token_similarity', score['aggregate']['tokenSimilarityMean'], 'ratio')
        )
        events.append(BenchMetrics.event(run_id, 'aggregate_rtf', score['aggregate']['rtfMean'], 'ratio'))
        BenchMetrics(self.METRICS_PATH).write(events)
        print(f'bench metrics -> {self.METRICS_PATH}')

    def run(self) -> None:
        archive = json.loads(self.archive_path.read_text(encoding='utf-8'))
        reference = MacReferenceReader(self.REFERENCE_PATH)
        mac_by_window = reference.by_window

        rows = []
        # Archive schemas across app generations: windows[]+windowNumber (intermediate),
        # windows[]+window (Pixel T1) and segments[]+segmentNumber (current app).
        device_windows = archive.get('windows') or archive.get('segments')
        for device in device_windows:
            window = device.get('windowNumber') or device.get('window') or device.get('segmentNumber')
            device.setdefault('realTimeFactor', device.get('rtf'))
            mac = mac_by_window.get(window)
            if mac is None:
                raise SystemExit(f"device window {window} has no Mac reference — regenerate the reference")
            rows.append(self.build_row(device, mac, window))

        excluded = reference.excluded_window
        aggregate = [row for row in rows if row['window'] != excluded]
        excluded_rows = [row for row in rows if row['window'] == excluded]

        score = {
            'archive': str(self.archive_path),
            'reference': str(self.REFERENCE_PATH),
            'identity': f"{archive.get('engineName', archive.get('identityName', 'unknown'))} "
                        f"{archive.get('engineVersion', archive.get('identityVersion', 'unknown'))}",
            'aggregate': {
                'nbWindows': len(aggregate),
                'werMean': statistics.fmean(row['wer'] for row in aggregate if row['wer'] is not None),
                'werMax': max(row['wer'] for row in aggregate if row['wer'] is not None),
                'tokenSimilarityMean': statistics.fmean(
                    row['tokenSimilarity'] for row in aggregate if row['tokenSimilarity'] is not None
                ),
                'rtfMean': statistics.fmean(row['rtf'] for row in aggregate),
                'encodeMsTotal': sum(row['encodeMs'] for row in aggregate),
                'decodeMsTotal': sum(row['decodeMs'] for row in aggregate),
                'wallMsTotal': sum(row['wallMs'] for row in aggregate),
            },
            'windows': rows,
        }

        self.print_report(score, rows, aggregate, excluded_rows, reference)
        self.SCORE_PATH.write_text(json.dumps(score, ensure_ascii=False, indent=2), encoding='utf-8')
        print(f"\nscore json -> {self.SCORE_PATH}")
        self.write_metrics(score, rows)


if __name__ == '__main__':
    FreeDecodeScorer(sys.argv[1] if len(sys.argv) > 1 else None).run()
