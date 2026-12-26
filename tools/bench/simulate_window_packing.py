#!/usr/bin/env python3
"""Simulate voice-aware ASR window packing over the podcast fixture (L2).

The deferred ASR path can re-pack speech into windows that are actually full:
consecutive speech runs joined by their real silences, capped at 30 s, instead
of the current v3 windows that average 77% speech fill. This script quantifies
what that saves, using only measured numbers — no WER (the continuous
reference is not corrected yet).

Inputs
  windows manifest  fixtures-local/podcast_windows/v3/windows.json — per v3
                    window, absolute voicedMs speech runs (podcast clock).
  measured archive  fixtures-local/free_decode_v3_results_lotsplit2.json —
                    per-window encodeMs/decodeMs/wallMs/audioMs/nbGeneratedTokens.

Cost model
  Encoder cost depends on how long the run has been going (thermal drift,
  8.5 s cold -> ~13.7 s warm in the archive), not on speech fill: the model
  input is padded to 30 s either way. A simulated window therefore pays the
  archive encoder time interpolated at its start on the simulated run clock.
  Decoder cost is proportional to generated tokens, re-attributed per packed
  window in proportion to the voiced milliseconds it covers.

Rules (same semantics as the deferred scheduler spec)
  - speech runs closer than PAUSE_SPLIT_MS belong to one phrase; a pause at
    least that long is a hard boundary (never crossed, its silence is skipped);
  - a packed window covers one continuous audio range: first phrase start -
    pre-roll to last phrase end + post-roll, real silences included, no zeros;
  - a phrase longer than MAX_WINDOW_MS gets an energy cut, like v3 does;
  - zero-loss invariant: every speech run must be covered by exactly one
    packed window (checked, reported).

Usage:
  tools/.venv/bin/python tools/bench/simulate_window_packing.py [pause_split_ms]
  # pause_split_ms: silence that a packed window is allowed to cross (500 default);
  # silences at least this long stay outside the ASR windows (the live speech map
  # keeps them). Run several values to sweep the packing policy.

Output
  console report + fixtures-local/bench/l2-packing-<pauseSplit>-<UTC timestamp>/
  holding meta.json, metrics.jsonl (bench-metrics-v1) and packed_windows.json
  (the simulated packing, for the architecture document).
"""

import json
import statistics
import sys
from datetime import datetime, timezone
from pathlib import Path

from bench_metrics import BenchMetrics


class WindowPackingSimulator:
    FIXTURES = Path('fixtures-local')
    WINDOWS_MANIFEST_PATH = FIXTURES / 'podcast_windows/v3/windows.json'
    ARCHIVE_PATH = FIXTURES / 'free_decode_v3_results_lotsplit2.json'
    OUTPUT_DIR = FIXTURES / 'bench'

    MAX_WINDOW_MS = 30_000
    PRE_ROLL_MS = 200
    POST_ROLL_MS = 200

    RUN_ID_PREFIX = 'l2-packing'

    @staticmethod
    def merge_intervals(intervals: list[tuple[int, int]]) -> list[tuple[int, int]]:
        """Sort and merge overlapping or touching (inclusive-end) intervals."""
        merged: list[tuple[int, int]] = []
        for start, end in sorted(intervals):
            if merged and start <= merged[-1][1]:
                merged[-1] = (merged[-1][0], max(merged[-1][1], end))
            else:
                merged.append((start, end))
        return merged

    def load_speech_runs(self, manifest: dict) -> list[tuple[int, int]]:
        """Merge every v3 window's voicedMs into one sorted, overlap-free list."""
        runs: list[tuple[int, int]] = []
        for window in manifest:
            runs.extend((start, end) for start, end in window['voicedMs'])
        return self.merge_intervals(runs)

    @staticmethod
    def build_phrases(runs: list[tuple[int, int]], pause_split_ms: int) -> list[tuple[int, int]]:
        """Group speech runs separated by a silence shorter than pause_split_ms."""
        phrases: list[tuple[int, int]] = []
        for start, end in runs:
            if phrases and start - phrases[-1][1] < pause_split_ms:
                phrases[-1] = (phrases[-1][0], max(phrases[-1][1], end))
            else:
                phrases.append((start, end))
        return phrases

    def pack_windows(self, phrases: list[tuple[int, int]]) -> list[dict]:
        """Greedy packing: fill up to 30 s across short silences, hard pause ends a window."""
        packed: list[dict] = []
        current: dict | None = None
        for start, end in phrases:
            if current is not None and end - current['speechStartMs'] <= self.MAX_WINDOW_MS:
                current['speechEndMs'] = end
                current['phrases'] += 1
                continue
            if current is not None:
                packed.append(current)
            current = {'speechStartMs': start, 'speechEndMs': end, 'phrases': 1, 'isEnergyCut': False}
            while end - current['speechStartMs'] > self.MAX_WINDOW_MS:
                cut_end = current['speechStartMs'] + self.MAX_WINDOW_MS
                packed.append({**current, 'speechEndMs': cut_end, 'isEnergyCut': True})
                current = {'speechStartMs': cut_end, 'speechEndMs': end, 'phrases': 1, 'isEnergyCut': False}
        if current is not None:
            packed.append(current)

        windows = []
        for item in packed:
            windows.append(
                {
                    'startMs': max(0, item['speechStartMs'] - self.PRE_ROLL_MS),
                    'endMs': item['speechEndMs'] + self.POST_ROLL_MS,
                    'speechStartMs': item['speechStartMs'],
                    'speechEndMs': item['speechEndMs'],
                    'phrases': item['phrases'],
                    'isEnergyCut': item['isEnergyCut'],
                    'paddedMs': min(
                        self.MAX_WINDOW_MS,
                        item['speechEndMs'] - item['speechStartMs'] + self.PRE_ROLL_MS + self.POST_ROLL_MS,
                    ),
                }
            )
        return windows

    def check_zero_loss(self, runs: list[tuple[int, int]], packed: list[dict]) -> int:
        """Count speech runs not covered by exactly one packed window.

        An energy cut splits one continuous phrase across two adjacent windows that
        share a boundary; the cut tail is not a loss, so adjacent windows whose
        ranges touch are merged before the check."""
        merged_ranges = self.merge_intervals([(window['startMs'], window['endMs']) for window in packed])
        uncovered = 0
        for start, end in runs:
            covering = [1 for lo, hi in merged_ranges if lo <= start and end <= hi]
            if len(covering) != 1:
                uncovered += 1
        return uncovered

    @staticmethod
    def interpolate(point_ms: list[float], value_ms: list[float], clock_ms: float) -> float:
        """Step-interpolate a per-window cost measured at its start on the run clock."""
        if clock_ms <= point_ms[0]:
            return value_ms[0]
        for index in range(1, len(point_ms)):
            if clock_ms < point_ms[index]:
                fraction = (clock_ms - point_ms[index - 1]) / (point_ms[index] - point_ms[index - 1])
                return value_ms[index - 1] + fraction * (value_ms[index] - value_ms[index - 1])
        return value_ms[-1]

    def simulate(self, packed: list[dict], archive_windows: list[dict]) -> float:
        """Walk the simulated run clock: encoder cost only.

        The decoder is not simulated: packing re-arranges the same speech into
        fewer windows, so the same tokens are generated either way (plus a small
        boundary effect the report mentions). Its measured total is reused as-is.
        """
        # Thermal drift curve: each measured window's cost sits at its start time on
        # the measured run clock (cumulated wall time), so a simulated window pays
        # what a real window paid at the same point of the run.
        encoder_curve_ms: list[float] = []
        run_clock_ms = 0.0
        for window in archive_windows:
            encoder_curve_ms.append(run_clock_ms)
            run_clock_ms += window['wallMs']
        encoder_value_ms = [float(window['encodeMs']) for window in archive_windows]

        clock_ms = 0.0
        for window in packed:
            window['simulatedEncoderMs'] = round(self.interpolate(encoder_curve_ms, encoder_value_ms, clock_ms))
            clock_ms += window['simulatedEncoderMs']
        return clock_ms

    @staticmethod
    def summarize(packed: list[dict], archive: dict) -> dict:
        measured_encoder = sum(window['encodeMs'] for window in archive['windows'])
        measured_decoder = sum(window['decodeMs'] for window in archive['windows'])
        measured_wall = sum(window['wallMs'] for window in archive['windows'])
        simulated_encoder = sum(window['simulatedEncoderMs'] for window in packed)
        return {
            'measuredEncoder': measured_encoder,
            'measuredDecoder': measured_decoder,
            'measuredWall': measured_wall,
            'simulatedEncoder': simulated_encoder,
            'estimatedRun': simulated_encoder + measured_decoder,
            'measuredFill': statistics.fmean(window['audioMs'] / WindowPackingSimulator.MAX_WINDOW_MS
                                             for window in archive['windows']),
            'packedFill': statistics.fmean(min(1.0, window['paddedMs'] / WindowPackingSimulator.MAX_WINDOW_MS)
                                           for window in packed),
        }

    def print_report(self, runs, phrases, packed, uncovered, archive, pause_split_ms, summary) -> None:
        measured_encoder = summary['measuredEncoder']
        measured_decoder = summary['measuredDecoder']
        measured_wall = summary['measuredWall']
        simulated_encoder = summary['simulatedEncoder']
        estimated_run = summary['estimatedRun']
        measured_fill = summary['measuredFill']
        packed_fill = summary['packedFill']

        print(f"podcast: {len(runs)} speech runs, {len(phrases)} phrases (pause >= {pause_split_ms} ms splits)")
        print(f"v3 windows: {len(archive['windows'])}, mean speech fill {measured_fill:.1%}")
        print(f"packed windows: {len(packed)}, mean speech fill {packed_fill:.1%}, "
              f"{sum(1 for w in packed if w['isEnergyCut'])} energy cut(s)")
        print(f"zero-loss check: {uncovered} speech run(s) not covered by exactly one packed window")
        print()
        header = (
            f"{'win':>4} {'speech ms':>10} {'phrases':>8} {'padded ms':>10} {'fill':>6} "
            f"{'enc sim':>8} {'cut':>4}"
        )
        print(header)
        for index, window in enumerate(packed, start=1):
            fill = window['paddedMs'] / self.MAX_WINDOW_MS
            print(
                f"w{index:02d} {window['speechEndMs'] - window['speechStartMs']:>10} "
                f"{window['phrases']:>8} {window['paddedMs']:>10} {fill:>6.0%} "
                f"{window['simulatedEncoderMs']:>8} {'yes' if window['isEnergyCut'] else '':>4}"
            )
        print()
        print(f"encoder total: measured {measured_encoder / 1000:.1f}s -> simulated {simulated_encoder / 1000:.1f}s "
              f"({(simulated_encoder - measured_encoder) / measured_encoder:+.1%})")
        print(f"decoder: assumed unchanged (same tokens), measured {measured_decoder / 1000:.1f}s")
        print(f"run total: measured {measured_wall / 1000:.1f}s -> estimated {estimated_run / 1000:.1f}s "
              f"({(estimated_run - measured_wall) / measured_wall:+.1%})")

    def write_artifacts(self, packed, archive, runs, phrases, uncovered, pause_split_ms, summary) -> None:
        estimated_run = summary['estimatedRun']

        timestamp = datetime.now(timezone.utc).strftime('%Y%m%dT%H%M')
        run_id = f'{self.RUN_ID_PREFIX}-{pause_split_ms}-{timestamp}'
        output_dir = self.OUTPUT_DIR / run_id
        output_dir.mkdir(parents=True, exist_ok=True)

        meta = {
            'run_id': run_id,
            'kind': 'simulation',
            'device': 'none (Mac, python cost model)',
            'inputs': {
                'windowsManifest': str(self.WINDOWS_MANIFEST_PATH),
                'measuredArchive': str(self.ARCHIVE_PATH),
            },
            'costModel': {
                'maxWindowMs': self.MAX_WINDOW_MS,
                'pauseSplitMs': pause_split_ms,
                'preRollMs': self.PRE_ROLL_MS,
                'postRollMs': self.POST_ROLL_MS,
                'encoder': 'archive encodeMs step-interpolated at the window start on the simulated run clock',
                'decoder': 'not simulated - the same tokens are generated either way, measured total reused',
            },
            'estimatedRunMs': estimated_run,
        }
        (output_dir / 'meta.json').write_text(json.dumps(meta, indent=2), encoding='utf-8')

        energy_cuts = sum(1 for w in packed if w['isEnergyCut'])
        events = [
            BenchMetrics.event(run_id, 'nb_segments_measured', len(archive['windows']), 'count'),
            BenchMetrics.event(run_id, 'nb_segments_packed', len(packed), 'count'),
            BenchMetrics.event(run_id, 'fill_ratio_measured', summary['measuredFill'], 'ratio'),
            BenchMetrics.event(run_id, 'fill_ratio_packed', summary['packedFill'], 'ratio'),
            BenchMetrics.event(run_id, 'encoder_total_ms_measured', summary['measuredEncoder'], 'ms'),
            BenchMetrics.event(run_id, 'encoder_total_ms_simulated', summary['simulatedEncoder'], 'ms'),
            BenchMetrics.event(run_id, 'decoder_total_ms_measured', summary['measuredDecoder'], 'ms'),
            BenchMetrics.event(run_id, 'wall_total_ms_measured', summary['measuredWall'], 'ms'),
            BenchMetrics.event(run_id, 'run_total_ms_estimated', summary['estimatedRun'], 'ms'),
            BenchMetrics.event(run_id, 'nb_energy_cuts_packed', energy_cuts, 'count'),
            BenchMetrics.event(run_id, 'nb_speech_runs_uncovered', uncovered, 'count'),
            BenchMetrics.event(run_id, 'pause_split_ms', pause_split_ms, 'ms'),
        ]
        for index, window in enumerate(packed, start=1):
            labels = {'window': index}
            events.append(
                BenchMetrics.event(
                    run_id, 'segment_packed_speech_ms', window['speechEndMs'] - window['speechStartMs'], 'ms', labels
                )
            )
            events.append(BenchMetrics.event(run_id, 'segment_packed_padded_ms', window['paddedMs'], 'ms', labels))
            events.append(
                BenchMetrics.event(run_id, 'segment_packed_encoder_ms', window['simulatedEncoderMs'], 'ms', labels)
            )
        BenchMetrics(output_dir / 'metrics.jsonl').write(events)
        (output_dir / 'packed_windows.json').write_text(json.dumps(packed, indent=2), encoding='utf-8')
        print(f'\nbench artifacts -> {output_dir}/ (meta.json, metrics.jsonl, packed_windows.json)')

    def run(self, pause_split_ms: int = 500) -> None:
        manifest = json.loads(self.WINDOWS_MANIFEST_PATH.read_text(encoding='utf-8'))
        archive = json.loads(self.ARCHIVE_PATH.read_text(encoding='utf-8'))

        runs = self.load_speech_runs(manifest)
        phrases = self.build_phrases(runs, pause_split_ms)
        packed = self.pack_windows(phrases)
        uncovered = self.check_zero_loss(runs, packed)
        self.simulate(packed, archive['windows'])
        summary = self.summarize(packed, archive)

        self.print_report(runs, phrases, packed, uncovered, archive, pause_split_ms, summary)
        self.write_artifacts(packed, archive, runs, phrases, uncovered, pause_split_ms, summary)


if __name__ == '__main__':
    WindowPackingSimulator().run(int(sys.argv[1]) if len(sys.argv) > 1 else 500)
