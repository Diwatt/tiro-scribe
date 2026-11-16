"""Histogramme des durées de segments VAD + nombre d'appels ASR (regroupement acté).

Harnais desktop de mesure : Silero v5 ONNX réel (même contrat que l'export .pte
de l'app : input [1, 64+512], state [2,1,128] remis en retour) + réplique fidèle
de `src/Pipeline/SpeechCutter.ts` après regroupement (états waiting/collecting/
scanning, spans VAD aux bornes d'origine, gaps tronqués du stockage mais comptés
sur l'horloge absolue, cap groupe à 28 s de samples = 2800 frames mel).

Sortie par fichier : histogramme des durées de spans VAD (ce qui deviendrait
les utterances) + nombre d'appels ASR réels (groupes) comparé au découpage
historique (1 appel par segment VAD).

Usage : fixtures-local/.venv/bin/python fixtures-local/segment_histogram.py <wav...>
"""

import math
import os
import sys

import numpy as np
import onnxruntime as ort

SAMPLE_RATE_HZ = 16000
WINDOW_SAMPLES = 512
CONTEXT_SAMPLES = 64
HIDDEN_SIZE = 128
ONNX_PATH = os.path.join(os.path.dirname(__file__), "vad", "silero_vad_16k_flat.onnx")

# Réplique exacte des constantes de src/Pipeline/SpeechCutter.ts.
VOICED_THRESHOLD = 0.5
SILENCE_THRESHOLD = 0.35
MIN_SEGMENT_DURATION_MS = 2000
MAX_SEGMENT_DURATION_MS = 28000
SILENCE_WINDOWS_TO_CLOSE = 3
PRE_ROLL_WINDOWS = 10
MAX_GROUP_DURATION_MS = 28000

BUCKET_EDGES_MS = [0, 2000, 5000, 10000, 15000, 20000, 25000, 28001]
CURRENT_ASR_MS_PER_RUN = 2000


def load_wav_samples(path):
    import wave

    with wave.open(path, "rb") as handle:
        channel_count = handle.getnchannels()
        sample_rate = handle.getframerate()
        raw = handle.readframes(handle.getnframes())
    if sample_rate != SAMPLE_RATE_HZ or channel_count != 1:
        raise SystemExit(f"{path}: expected 16 kHz mono, got {sample_rate} Hz x {channel_count} channels")
    return np.frombuffer(raw, dtype=np.int16).astype(np.float32) / 32768.0


class SpeechCutterProbe:
    """Machine à états identique à SpeechCutter.ts (regroupement), instrumentée."""

    def __init__(self):
        self.received_samples = 0
        self.last_stocked_end_sample = 0
        self.max_group_samples = MAX_GROUP_DURATION_MS * SAMPLE_RATE_HZ // 1000
        self.group_windows = 0
        self.piece_window_count = 0
        self.pre_roll = []
        self.silence_window_count = 0
        self.span_start_sample = 0
        self.span_window_count = 0
        self.spans = []
        self.state = "waiting"

    def cut(self, speech_probability):
        self.received_samples += WINDOW_SAMPLES
        if self.state == "waiting":
            return self._wait(speech_probability)
        if self.state == "scanning":
            return self._scan(speech_probability)
        return self._collect(speech_probability)

    def end_of_stream(self):
        if self.state == "waiting":
            return None
        if self.state == "collecting" and self.span_window_count > 0:
            if self._span_duration_ms() >= MIN_SEGMENT_DURATION_MS:
                self._close_span(self.received_samples)
            else:
                self._discard_span()
        return self._close_group()

    def _push_pre_roll(self):
        self.pre_roll.append(1)
        if len(self.pre_roll) > PRE_ROLL_WINDOWS:
            self.pre_roll.pop(0)

    def _wait(self, speech_probability):
        if speech_probability < VOICED_THRESHOLD:
            self._push_pre_roll()
            return None
        self._open_span_after_gap()
        self._append(speech_probability)
        return None

    def _scan(self, speech_probability):
        if speech_probability < VOICED_THRESHOLD:
            self._push_pre_roll()
            return None
        emitted = self._close_group_before_overflow(len(self.pre_roll) + 1)
        self._open_span_after_gap()
        self._append(speech_probability)
        return emitted

    def _collect(self, speech_probability):
        emitted = self._close_group_before_overflow(1)
        self._append(speech_probability)
        if emitted is None:
            emitted = self._close_group_if_full()
        return emitted

    def _open_span_after_gap(self):
        self.piece_window_count += len(self.pre_roll)
        self.group_windows += len(self.pre_roll)
        self.pre_roll = []
        self.state = "collecting"

    def _append(self, speech_probability):
        if self.span_window_count == 0:
            self.span_start_sample = self.received_samples - (self.piece_window_count + 1) * WINDOW_SAMPLES
            self.span_window_count = self.piece_window_count
        self.group_windows += 1
        self.piece_window_count += 1
        self.span_window_count += 1
        self.last_stocked_end_sample = self.received_samples
        if speech_probability < SILENCE_THRESHOLD:
            self.silence_window_count += 1
            if self.silence_window_count >= SILENCE_WINDOWS_TO_CLOSE:
                if self._span_duration_ms() >= MIN_SEGMENT_DURATION_MS:
                    self._close_span(self.received_samples)
                else:
                    self._discard_span()
                self.state = "scanning"
            return
        self.silence_window_count = 0
        if self._span_duration_ms() >= MAX_SEGMENT_DURATION_MS:
            self._close_span(self.received_samples)

    def _close_group_before_overflow(self, incoming_window_count):
        if (self.group_windows + incoming_window_count) * WINDOW_SAMPLES <= self.max_group_samples:
            return None
        if self.state == "collecting":
            if self._span_duration_ms() >= MIN_SEGMENT_DURATION_MS:
                self._close_span(self.received_samples - WINDOW_SAMPLES)
            else:
                self._discard_span()
        return self._close_group()

    def _close_group_if_full(self):
        if self.group_windows * WINDOW_SAMPLES < self.max_group_samples:
            return None
        return self._close_group()

    def _close_span(self, end_sample):
        self.spans.append((self._ms(self.span_start_sample), self._ms(end_sample)))
        self.piece_window_count = 0
        self.span_window_count = 0
        self.silence_window_count = 0

    def _discard_span(self):
        self.group_windows -= self.span_window_count
        self.piece_window_count -= self.span_window_count
        self.last_stocked_end_sample = self.span_start_sample
        self.span_window_count = 0
        self.silence_window_count = 0

    def _close_group(self):
        if self.piece_window_count > 0:
            self._close_span(self.last_stocked_end_sample)
        group = list(self.spans)
        self.spans = []
        self.piece_window_count = 0
        self.span_window_count = 0
        self.silence_window_count = 0
        self.group_windows = 0
        self.last_stocked_end_sample = 0
        return group

    def _span_duration_ms(self):
        return self._ms(self.received_samples - self.span_start_sample)

    def _ms(self, samples):
        return round(samples / SAMPLE_RATE_HZ * 1000)


def vad_probabilities(session, samples):
    probabilities = []
    state = np.zeros((2, 1, HIDDEN_SIZE), dtype=np.float32)
    context = np.zeros((1, CONTEXT_SAMPLES), dtype=np.float32)
    input_names = {graph_input.name for graph_input in session.get_inputs()}
    window_count = len(samples) // WINDOW_SAMPLES
    windows = samples[: window_count * WINDOW_SAMPLES].reshape(window_count, WINDOW_SAMPLES)
    for window in windows:
        program_input = np.concatenate([context, window.reshape(1, -1)], axis=1)
        feeds = {"input": program_input, "state": state}
        if "sr" in input_names:
            feeds["sr"] = np.array(SAMPLE_RATE_HZ, dtype=np.int64)
        probability, state = session.run(None, feeds)
        probabilities.append(float(probability.reshape(-1)[0]))
        context = window[-CONTEXT_SAMPLES:].reshape(1, CONTEXT_SAMPLES)
    return probabilities


def print_report(label, spans_ms, group_count, voiced_count, audio_duration_s):
    durations = np.array(spans_ms, dtype=np.float64)
    span_count = len(durations)
    print(f"\n{label}")
    print(f"  audio {audio_duration_s:.1f} s, fenetres VAD voiced(>=0.5): {voiced_count}")
    if span_count == 0:
        print("  spans emis: 0 (aucune parole reconnue)")
        return
    print(
        f"  spans VAD (utterances): {span_count} | moyenne {durations.mean()/1000:.1f} s | "
        f"mediane {np.median(durations)/1000:.1f} s | min {durations.min()/1000:.1f} s | "
        f"max {durations.max()/1000:.1f} s | part < 5 s: {(durations < 5000).mean()*100:.0f} %"
    )
    buckets = [int(((durations >= low) & (durations < high)).sum()) for low, high in zip(BUCKET_EDGES_MS[:-1], BUCKET_EDGES_MS[1:])]
    labels = ["0-2s", "2-5s", "5-10s", "10-15s", "15-20s", "20-25s", "25-28s"]
    print("  histogramme: " + " | ".join(f"{name}: {count}" for name, count in zip(labels, buckets)))
    print(
        f"  appels ASR: {group_count} regroupes (~{group_count * CURRENT_ASR_MS_PER_RUN / 60000:.1f} min) "
        f"vs {span_count} historiques 1-segment-1-run (~{span_count * CURRENT_ASR_MS_PER_RUN / 60000:.1f} min)"
    )


def main():
    paths = sys.argv[1:]
    if not paths:
        raise SystemExit(__doc__)
    session = ort.InferenceSession(ONNX_PATH, providers=["CPUExecutionProvider"])
    for path in paths:
        samples = load_wav_samples(path)
        audio_duration_s = len(samples) / SAMPLE_RATE_HZ
        probabilities = vad_probabilities(session, samples)
        probe = SpeechCutterProbe()
        groups = []
        for probability in probabilities:
            group = probe.cut(probability)
            if group is not None:
                groups.append(group)
        final_group = probe.end_of_stream()
        if final_group is not None:
            groups.append(final_group)
        spans_ms = [end - start for group in groups for start, end in group]
        voiced_count = sum(probability >= VOICED_THRESHOLD for probability in probabilities)
        print_report(os.path.basename(path), spans_ms, len(groups), voiced_count, audio_duration_s)


if __name__ == "__main__":
    main()
