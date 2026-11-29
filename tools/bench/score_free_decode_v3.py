#!/usr/bin/env python3
"""Score the device free-decode archive against the regenerated Mac reference.

Per window (execution order from the device archive):
  WER       device text vs Mac text (ref = Mac, hyp = device), words normalized
            by text_normalization (same rules as every WER in this project);
  tokens    normalized edit-distance similarity of the two token streams
            (1.0 = identical stream), when both sides carry tokenIds;
  timing    device RTF / encode / decode / wall, Mac decode for comparison.

Window 1 (voice over the jingle) is a known limitation: it shows in its own
section and never enters the aggregate — the exclusion comes from the
reference's meta.knownLimitation, not from this script.

Loop cuts are listed side by side (count + cut position) so a device-only cut
or a lost cut is obvious.

Usage:
  fixtures-local/.venv/bin/python fixtures-local/score_free_decode_v3.py \
      [archive.json]   # default fixtures-local/free_decode_v3_results.json
Output: console report + fixtures-local/free_decode_v3_score.json
"""

import json
import statistics
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

from text_normalization import normalize  # noqa: E402

FIXTURES = Path('fixtures-local')
ARCHIVE_PATH = Path(sys.argv[1]) if len(sys.argv) > 1 else FIXTURES / 'free_decode_v3_results.json'
REFERENCE_PATH = FIXTURES / 'mac_reference_v3.json'
SCORE_PATH = FIXTURES / 'free_decode_v3_score.json'
METRICS_PATH = FIXTURES / 'free_decode_v3_score.metrics.jsonl'


def word_edit_distance(reference: list[str], hypothesis: list[str]) -> int:
    best = list(range(len(hypothesis) + 1))
    for reference_index, reference_word in enumerate(reference, start=1):
        current = [reference_index]
        for hypothesis_index, hypothesis_word in enumerate(hypothesis, start=1):
            substitution = best[hypothesis_index - 1] + (reference_word != hypothesis_word)
            current.append(min(best[hypothesis_index] + 1, current[hypothesis_index - 1] + 1, substitution))
        best = current
    return best[-1]


def wer(reference_text: str, hypothesis_text: str) -> float | None:
    reference = normalize(reference_text).split()
    hypothesis = normalize(hypothesis_text).split()
    if not reference:
        return None
    return word_edit_distance(reference, hypothesis) / len(reference)


def token_similarity(first: list[int], second: list[int]) -> float | None:
    if not first and not second:
        return None
    ceiling = max(len(first), len(second))
    distance = word_edit_distance([str(token) for token in first], [str(token) for token in second])
    return 1 - distance / ceiling


def prefix_match(first: list[int], second: list[int]) -> int:
    matched = 0
    for left, right in zip(first, second):
        if left != right:
            break
        matched += 1
    return matched


def main():
    archive = json.loads(ARCHIVE_PATH.read_text(encoding='utf-8'))
    reference = json.loads(REFERENCE_PATH.read_text(encoding='utf-8'))
    mac_by_window = {record['window']: record for record in reference['windows']}
    excluded = reference['meta'].get('knownLimitation', {}).get('window')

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
        row = {
            'window': window,
            'wer': wer(mac['text'], device['text']),
            'tokenSimilarity': token_similarity(device.get('tokenIds', []), mac.get('tokenIds', [])),
            'nbTokensPrefixMatched': prefix_match(device.get('tokenIds', []), mac.get('tokenIds', []))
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
        rows.append(row)

    aggregate = [row for row in rows if row['window'] != excluded]
    excluded_rows = [row for row in rows if row['window'] == excluded]

    score = {
        'archive': str(ARCHIVE_PATH),
        'reference': str(REFERENCE_PATH),
        'identity': f"{archive.get('engineName', archive.get('identityName', 'unknown'))} {archive.get('engineVersion', archive.get('identityVersion', 'unknown'))}",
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

    print(f"device: {score['identity']} — archive: {ARCHIVE_PATH.name}")
    print(f"reference: {REFERENCE_PATH.name} (Mac)\n")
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
        print(f"\nWINDOW {excluded} — known limitation ({reference['meta']['knownLimitation']['reason']}):")
        print(f"  WER {row['wer'] if row['wer'] is not None else '-'} — token similarity {row['tokenSimilarity']}")

    loop_rows = [row for row in rows if row['deviceLoopBreaks'] or row['macLoopBreaks']]
    print(f"\nLoop cuts ({len(loop_rows)} window(s)):")
    for row in loop_rows:
        print(
            f"  w{row['window']:02d}: device {row['deviceLoopBreaks']} cut@{row['deviceLoopBreakMs']}ms — "
            f"Mac {row['macLoopBreaks']} cut@{row['macLoopBreakMs']}ms"
        )

    SCORE_PATH.write_text(json.dumps(score, ensure_ascii=False, indent=2), encoding='utf-8')
    print(f"\nscore json -> {SCORE_PATH}")

    # The same numbers in the standard bench-metrics-v1 format: one JSON line
    # per measurement, so cross-run comparisons are plain DuckDB queries.
    run_id = ARCHIVE_PATH.stem
    events = []
    for row in rows:
        labels = {'segment': row['window']}
        if row['wer'] is not None:
            events.append({'run_id': run_id, 'metric': 'segment_wer', 'value': row['wer'], 'unit': 'ratio', 'labels': labels})
        if row['tokenSimilarity'] is not None:
            events.append(
                {'run_id': run_id, 'metric': 'segment_token_similarity', 'value': row['tokenSimilarity'], 'unit': 'ratio', 'labels': labels}
            )
        events.append({'run_id': run_id, 'metric': 'segment_encode_ms', 'value': row['encodeMs'], 'unit': 'ms', 'labels': labels})
        events.append({'run_id': run_id, 'metric': 'segment_decode_ms', 'value': row['decodeMs'], 'unit': 'ms', 'labels': labels})
        events.append({'run_id': run_id, 'metric': 'segment_wall_ms', 'value': row['wallMs'], 'unit': 'ms', 'labels': labels})
    events.append(
        {'run_id': run_id, 'metric': 'aggregate_wer', 'value': score['aggregate']['werMean'], 'unit': 'ratio', 'labels': {}}
    )
    events.append(
        {
            'run_id': run_id,
            'metric': 'aggregate_token_similarity',
            'value': score['aggregate']['tokenSimilarityMean'],
            'unit': 'ratio',
            'labels': {},
        }
    )
    events.append({'run_id': run_id, 'metric': 'aggregate_rtf', 'value': score['aggregate']['rtfMean'], 'unit': 'ratio', 'labels': {}})
    METRICS_PATH.write_text(''.join(f'{json.dumps(event, ensure_ascii=False)}\n' for event in events), encoding='utf-8')
    print(f'bench metrics -> {METRICS_PATH}')


if __name__ == '__main__':
    main()
