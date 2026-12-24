#!/usr/bin/env python3
"""Continuous long-form draft of the podcast source with Whisper large-v3 fp32 (HF).

Independent of ANY windowing: the full 10-minute file goes through the HF
pipeline in native sequential long-form mode (no project VAD, no window
cutter, no padding). French language imposed, transcribe task, per-phrase
timestamps. Output is the DRAFT the human corrects once, start to finish —
every future measurement (WER on concatenated windowed/variant outputs) is
computed against the corrected continuous text.

Usage: .venv/bin/python transcribe_continuous_reference.py
Output: fixtures-local/podcast_reference/continuous_draft.json
"""

import json
import time
from pathlib import Path

import soundfile as sf
import torch
from transformers import pipeline


class ContinuousReferenceTranscriber:
    ROOT = Path(__file__).resolve().parents[2]
    FIXTURES = ROOT / "fixtures-local"
    SOURCE_WAV = FIXTURES / "podcast_16k.wav"
    OUT_JSON = FIXTURES / "podcast_reference" / "continuous_draft.json"
    OUT_TXT = FIXTURES / "podcast_reference" / "continuous_draft.txt"

    MODEL_ID = "openai/whisper-large-v3"
    SAMPLE_RATE_HZ = 16_000

    def transcribe(self, samples, device):
        pipe = pipeline("automatic-speech-recognition", model=self.MODEL_ID, dtype=torch.float32, device=device)
        return pipe(
            samples,
            return_timestamps=True,
            generate_kwargs={"language": "french", "task": "transcribe"},
        )

    def build_phrases(self, result, source_end_ms):
        phrases = []
        for chunk in result.get("chunks", []):
            text = str(chunk.get("text", "")).strip()
            if not text:
                continue
            start_s, end_s = chunk.get("timestamp", (None, None))
            start_ms = round(float(start_s) * 1000) if start_s is not None else 0
            end_ms = round(float(end_s) * 1000) if end_s is not None else source_end_ms
            if end_ms <= start_ms:
                end_ms = min(source_end_ms, start_ms + 1000)
            phrases.append({
                "index": len(phrases) + 1,
                "startMs": start_ms,
                "endMs": end_ms,
                "draft": text,
            })
        return phrases

    def run(self) -> None:
        samples, sample_rate = sf.read(str(self.SOURCE_WAV), dtype="float32")
        assert sample_rate == self.SAMPLE_RATE_HZ, f"expected 16 kHz, got {sample_rate}"
        device = "mps" if torch.backends.mps.is_available() else "cpu"
        print(f"source: {len(samples) / sample_rate:.1f} s | device: {device} | model: {self.MODEL_ID} (fp32, long-form)")

        started = time.perf_counter()
        try:
            result = self.transcribe(samples, device)
        except Exception as error:  # pragma: no cover - mps fallback
            print(f"device {device} failed ({error!r}) — falling back to cpu")
            device = "cpu"
            result = self.transcribe(samples, device)
        elapsed_s = time.perf_counter() - started

        source_end_ms = round(len(samples) / self.SAMPLE_RATE_HZ * 1000)
        phrases = self.build_phrases(result, source_end_ms)

        payload = {
            "page": "podcast-continuous-draft",
            "model": self.MODEL_ID,
            "precision": "fp32",
            "mode": "HF sequential long-form, no project VAD, no windowing, fr imposed",
            "device": device,
            "durationMs": source_end_ms,
            "decodeS": round(elapsed_s, 1),
            "nbPhrases": len(phrases),
            "phrases": phrases,
        }
        self.OUT_JSON.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")

        lines = []
        for phrase in phrases:
            lines.append(f"[{phrase['startMs'] / 1000:.1f}s -> {phrase['endMs'] / 1000:.1f}s] {phrase['draft']}")
        self.OUT_TXT.write_text("\n".join(lines), encoding="utf-8")

        print(f"phrases: {len(phrases)} — decode {elapsed_s:.0f} s")
        print(f"wrote {self.OUT_JSON}")
        print(f"wrote {self.OUT_TXT}")


if __name__ == "__main__":
    ContinuousReferenceTranscriber().run()
