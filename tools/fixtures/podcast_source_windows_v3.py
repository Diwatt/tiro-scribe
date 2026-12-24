#!/usr/bin/env python3
"""V3 windowing of the podcast source — silence-only cuts, padded spans, zero speech loss.

Rules (user, 13/11):
  1. Cut only inside VAD silence, never mid-speech. A window ends at the last
     silence before the 30 s Whisper limit, even if under-filled.
  2. ~200 ms margin around every VAD voiced run.
  3. Keep short silences (up to 0.5 s) between grouped spans instead of dropping them.
  4. Zero audio loss: every detected-speech ms belongs to at least one window,
     and to exactly one except at energy cut points of >30 s clusters (rule 5).
     Verified by this script (re-runnable with --verify-only).
  5. A speech cluster longer than 30 s is cut at the quietest point of its last
     seconds — preferring non-voiced frames (short internal pauses). No dedup.
  6. A window shorter than 5 s is never isolated: it absorbs the next cluster
    (energy-split if over 30 s), or merges into the previous one at stream end.

Detection base = raw Silero v5 speech probabilities with the standard Silero
hysteresis (open >= 0.5, close < 0.35 — like get_speech_timestamps). Since
13/11 the VAD no longer drops any audio: it only anchors window boundaries in
real pauses (gaps > 500 ms between runs). Internal short silences stay inside
the window audio.

Usage:
  .venv/bin/python podcast_source_windows_v3.py [--verify-only]
Output: fixtures-local/podcast_windows/v3/window_XX.wav + windows.json
"""

import argparse
import json
import sys
from pathlib import Path

import numpy as np
import soundfile as sf

sys.path.insert(0, str(Path(__file__).parent))

from segment_histogram import SileroVad  # noqa: E402


class PodcastWindowBuilder:
    ROOT = Path(__file__).resolve().parents[2]
    FIXTURES = ROOT / 'fixtures-local'
    SOURCE_WAV = FIXTURES / 'podcast_16k.wav'
    OUT_DIR = FIXTURES / 'podcast_windows' / 'v3'

    PADDING_MS = 200
    MERGE_GAP_MS = 500          # short silences up to this are kept inside the cluster audio
    MAX_WINDOW_MS = 30_000      # Whisper window
    MIN_ISOLATED_WINDOW_MS = 5_000  # a shorter window is never isolated (user rule, 13/11)
    ENERGY_SEARCH_MS = 5_000    # look for the min-energy cut point within this tail
    MIN_CUT_TAIL_MS = 1_000     # never cut closer than this to the window start
    VOICED_PENALTY = 1.0        # any non-voiced frame beats any voiced frame

    SAMPLE_RATE_HZ = SileroVad.SAMPLE_RATE_HZ
    WINDOW_SAMPLES = SileroVad.WINDOW_SAMPLES
    VOICED_THRESHOLD = SileroVad.VOICED_THRESHOLD
    SILENCE_THRESHOLD = SileroVad.SILENCE_THRESHOLD

    def voiced_runs(self, probabilities):
        """Silero hysteresis (like get_speech_timestamps): a run opens when the
        probability rises above VOICED_THRESHOLD (0.5) and closes after the last
        frame above SILENCE_THRESHOLD (0.35) once the probability has fallen below
        it. -> [(start_sample, end_sample)]"""
        runs = []
        start = None
        last_open_frame = None
        for index, probability in enumerate(probabilities):
            if probability >= self.VOICED_THRESHOLD and start is None:
                start = index * self.WINDOW_SAMPLES
            if probability >= self.SILENCE_THRESHOLD:
                last_open_frame = index
            elif start is not None and probability < self.SILENCE_THRESHOLD:
                runs.append((start, (last_open_frame + 1) * self.WINDOW_SAMPLES))
                start = None
                last_open_frame = None
        if start is not None:
            end_frame = (last_open_frame + 1) if last_open_frame is not None else len(probabilities)
            runs.append((start, end_frame * self.WINDOW_SAMPLES))
        return runs

    def build_clusters(self, runs, total_samples):
        """Pad each run by PADDING_MS, then merge runs whose RAW gap <= MERGE_GAP_MS
        (the short silence stays inside the merged cluster audio)."""
        pad = self.PADDING_MS * self.SAMPLE_RATE_HZ // 1000
        merge_gap = self.MERGE_GAP_MS * self.SAMPLE_RATE_HZ // 1000
        clusters = []
        previous_raw_end = None
        for start, end in runs:
            padded_start = max(0, start - pad)
            padded_end = min(total_samples, end + pad)
            if clusters and start - previous_raw_end <= merge_gap:
                clusters[-1] = (clusters[-1][0], max(clusters[-1][1], padded_end))
            else:
                clusters.append((padded_start, padded_end))
            previous_raw_end = end
        return clusters

    def split_long_cluster(self, samples, probabilities, start, end):
        """Split a >30 s cluster. The cut goes to the quietest frame of the search
        tail, preferring non-voiced frames (real short pauses inside the cluster);
        falls back to raw energy when the tail is continuous speech."""
        pieces = []
        cut_points = []
        cursor = start
        max_samples = self.MAX_WINDOW_MS * self.SAMPLE_RATE_HZ // 1000
        while end - cursor > max_samples:
            limit = cursor + max_samples
            search_start = max(
                cursor + self.MIN_CUT_TAIL_MS * self.SAMPLE_RATE_HZ // 1000,
                limit - self.ENERGY_SEARCH_MS * self.SAMPLE_RATE_HZ // 1000,
            )
            first_frame = search_start // self.WINDOW_SAMPLES + 1
            last_frame = limit // self.WINDOW_SAMPLES
            best_frame = None
            best_score = None
            for frame in range(first_frame, last_frame):
                chunk = samples[frame * self.WINDOW_SAMPLES:(frame + 1) * self.WINDOW_SAMPLES]
                if len(chunk) < self.WINDOW_SAMPLES:
                    continue
                energy = float(np.sqrt(np.mean(chunk * chunk)))
                score = energy + (self.VOICED_PENALTY if probabilities[frame] >= self.VOICED_THRESHOLD else 0.0)
                if best_score is None or score < best_score:
                    best_score = score
                    best_frame = frame
            cut = best_frame * self.WINDOW_SAMPLES if best_frame is not None else limit
            if cut <= cursor:
                cut = limit
            pieces.append((cursor, cut))
            cut_points.append(cut)
            cursor = cut
        pieces.append((cursor, end))
        return pieces, cut_points

    def build_windows(self, samples, probabilities, clusters):
        """Group consecutive clusters into a window while its CONTIGUOUS span
        (internal silences kept in the audio) fits the 30 s Whisper window.
        Cuts therefore only happen in silences; a >30 s cluster is pre-split (rule 5).
        A window shorter than MIN_ISOLATED_WINDOW_MS is never isolated: it absorbs
        the next cluster and is then energy-split if it exceeds 30 s (user rule)."""
        windows = []
        cuts = set()
        current = None
        max_samples = self.MAX_WINDOW_MS * self.SAMPLE_RATE_HZ // 1000
        min_isolated = self.MIN_ISOLATED_WINDOW_MS * self.SAMPLE_RATE_HZ // 1000

        for cluster_start, cluster_end in clusters:
            if cluster_end - cluster_start > max_samples:
                parts, part_cuts = self.split_long_cluster(samples, probabilities, cluster_start, cluster_end)
                cuts.update(part_cuts)
            else:
                parts = [(cluster_start, cluster_end)]
            for part_start, part_end in parts:
                if current is None:
                    current = [part_start, part_end]
                elif part_end - current[0] > max_samples and current[1] - current[0] >= min_isolated:
                    windows.append((current[0], current[1]))
                    current = [part_start, part_end]
                else:
                    # fits in 30 s, or current is too short to isolate: absorb
                    current[1] = part_end
                    if current[1] - current[0] > max_samples:
                        pieces, piece_cuts = self.split_long_cluster(samples, probabilities, current[0], current[1])
                        windows.extend(pieces[:-1])
                        cuts.update(piece_cuts)
                        current = list(pieces[-1])
        if current is not None:
            if current[1] - current[0] < min_isolated and windows and current[1] - windows[-1][0] <= max_samples:
                # end of stream: merge a too-short tail into the previous window
                windows[-1] = (windows[-1][0], current[1])
            else:
                windows.append((current[0], current[1]))
        return windows, cuts

    @classmethod
    def ms(cls, samples_value):
        return round(samples_value / cls.SAMPLE_RATE_HZ * 1000)

    def verify(self, samples, probabilities, verbose=True):
        """Rule 4: zero speech loss — every detected-speech sample is covered by the
        windows' union; a voiced run may only straddle two windows at an energy cut."""
        records = json.loads((self.OUT_DIR / "windows.json").read_text(encoding="utf-8"))
        runs = self.voiced_runs(probabilities)
        errors = []

        spans = [(record["startSample"], record["endSample"]) for record in records]
        for (start_a, end_a), (start_b, end_b) in zip(spans, spans[1:]):
            if end_a > start_b:
                errors.append(f"windows overlap at sample {end_a}")
        if spans != sorted(spans):
            errors.append("windows not sorted")

        total_samples = len(samples)
        for record in records:
            start_sample, end_sample = record["startSample"], record["endSample"]
            wav = sf.read(str(self.OUT_DIR / f"window_{record['window']:02d}.wav"), dtype="float32")[0]
            if len(wav) != end_sample - start_sample:
                errors.append(
                    f"window {record['window']}: wav {len(wav)} samples != expected {end_sample - start_sample}"
                )
            if start_sample < 0 or end_sample > total_samples:
                errors.append(f"window {record['window']} out of source bounds")

        for run_start, run_end in runs:
            run_end = min(run_end, total_samples)
            if run_end <= run_start:
                continue
            covered = 0
            straddlers = []
            for index, (start, end) in enumerate(spans):
                if start >= run_end:
                    break
                if end <= run_start:
                    continue
                covered += min(end, run_end) - max(start, run_start)
                straddlers.append(index)
            if covered < run_end - run_start:
                errors.append(
                    f"voiced run {self.ms(run_start)}-{self.ms(run_end)} ms loses "
                    f"{run_end - run_start - covered} samples"
                )
            elif len(straddlers) > 1:
                boundaries = [spans[index][1] for index in straddlers[:-1]]
                if not all(record["isEnergyCut"] for index in straddlers[:-1]
                           for record in [records[index]]):
                    errors.append(f"voiced run {self.ms(run_start)}-{self.ms(run_end)} ms split outside an energy cut")
                else:
                    print(f"  note: run {self.ms(run_start)}-{self.ms(run_end)} ms straddles an energy cut at "
                          f"{', '.join(str(self.ms(boundary)) for boundary in boundaries)} ms (rule 5, expected)")

        if verbose:
            speech_ms = sum(min(end, total_samples) - start for start, end in runs) / self.SAMPLE_RATE_HZ * 1000
            print(f"verify: {len(records)} windows, {len(runs)} voiced runs, {speech_ms:.0f} ms of detected speech")
            if errors:
                for error in errors:
                    print(f"  FAIL: {error}")
            else:
                print("  ZERO SPEECH LOSS: OK (disjoint windows, every voiced sample covered; splits only at energy cuts)")
        return not errors

    def run(self) -> int:
        parser = argparse.ArgumentParser()
        parser.add_argument("--verify-only", action="store_true")
        arguments = parser.parse_args()

        vad = SileroVad()
        samples = sf.read(str(self.SOURCE_WAV), dtype="float32")[0]
        probabilities = vad.probabilities(samples)

        if arguments.verify_only:
            return 0 if self.verify(samples, probabilities) else 1

        runs = self.voiced_runs(probabilities)
        clusters = self.build_clusters(runs, len(samples))
        windows, cuts = self.build_windows(samples, probabilities, clusters)

        self.OUT_DIR.mkdir(parents=True, exist_ok=True)
        records = []
        for index, (start, end) in enumerate(windows, start=1):
            wav = samples[start:end]
            sf.write(str(self.OUT_DIR / f"window_{index:02d}.wav"), wav, self.SAMPLE_RATE_HZ, subtype="PCM_16")
            runs_inside = [[self.ms(a), self.ms(b)] for a, b in runs if start <= a and b <= end]
            records.append({
                "window": index,
                "startMs": self.ms(start),
                "endMs": self.ms(end),
                "startSample": start,
                "endSample": end,
                "durationMs": self.ms(end) - self.ms(start),
                "nbVoicedRuns": len(runs_inside),
                "voicedMs": runs_inside,
                "isEnergyCut": end in cuts,
            })

        (self.OUT_DIR / "windows.json").write_text(
            json.dumps(records, ensure_ascii=False, indent=2), encoding="utf-8"
        )
        durations = [record["durationMs"] / 1000 for record in records]
        print(f"windows: {len(records)} — audio kept {sum(durations):.0f} s / source {len(samples) / self.SAMPLE_RATE_HZ:.0f} s")
        print(f"durations: min {min(durations):.1f} s | median {sorted(durations)[len(durations) // 2]:.1f} s | max {max(durations):.1f} s")
        print(f"energy cuts (>30 s clusters): {len(cuts)}")
        ok = self.verify(samples, probabilities)
        return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(PodcastWindowBuilder().run())
