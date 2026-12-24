#!/usr/bin/env python3
"""Generates the torchaudio-Kaldi fbank reference the DevConsole spectrogram-parity bench compares against.

Computes the Kaldi-compliant mel filter bank (80 bands, 25 ms window, 10 ms
shift, log energies, no dither) of a 16 kHz mono WAV with
torchaudio.compliance.kaldi.fbank — the same geometry the native
kaldi-native-fbank extractor uses — and writes it as base64 little-endian
float32 plus its geometry, so the device can compare frame by frame.
"""

import argparse
import base64
import json
import wave
from pathlib import Path


class SpeakerFbankReferenceGenerator:
    SAMPLE_RATE_HZ = 16000
    NB_BANDS = 80
    FRAME_SHIFT_MS = 10
    FRAME_LENGTH_MS = 25

    @classmethod
    def load_samples(cls, path: Path) -> list[int]:
        with wave.open(str(path), "rb") as handle:
            assert handle.getframerate() == cls.SAMPLE_RATE_HZ, f"expected 16 kHz, got {handle.getframerate()}"
            assert handle.getnchannels() == 1, f"expected mono, got {handle.getnchannels()}"
            assert handle.getsampwidth() == 2, f"expected 16-bit, got {handle.getsampwidth() * 8} bits"
            raw = handle.readframes(handle.getnframes())
        return [int.from_bytes(raw[index : index + 2], "little", signed=True) for index in range(0, len(raw), 2)]

    def run(self) -> None:
        parser = argparse.ArgumentParser(description=__doc__)
        parser.add_argument("wav", type=Path, help="16 kHz mono WAV input")
        parser.add_argument("--out", type=Path, required=True, help="reference JSON output")
        args = parser.parse_args()

        import torch  # noqa: PLC0415 — heavy import, only needed at run time
        import torchaudio  # noqa: PLC0415

        samples = self.load_samples(args.wav)
        waveform = torch.tensor(samples, dtype=torch.float32).unsqueeze(0) / 32768.0
        fbank = torchaudio.compliance.kaldi.fbank(
            waveform,
            sample_frequency=float(self.SAMPLE_RATE_HZ),
            num_mel_bins=self.NB_BANDS,
            frame_shift=float(self.FRAME_SHIFT_MS),
            frame_length=float(self.FRAME_LENGTH_MS),
            dither=0.0,
            energy_floor=0.0,
        )
        # Kaldi log energies on magnitude spectra: the native extractor uses the
        # same log-fbank convention (knf use_log_fbank + use_power defaults).
        values = fbank.squeeze(0).to(torch.float32).contiguous().flatten()
        nb_frames, nb_bands = values.numel() // fbank.shape[1], fbank.shape[1]
        payload = base64.b64encode(values.numpy().tobytes()).decode("ascii")

        reference = {
            "geometry": {
                "sampleRateHz": self.SAMPLE_RATE_HZ,
                "nbBands": nb_bands,
                "frameShiftMs": self.FRAME_SHIFT_MS,
                "frameLengthMs": self.FRAME_LENGTH_MS,
            },
            "nbFrames": nb_frames,
            "valuesBase64": payload,
        }
        args.out.write_text(json.dumps(reference), encoding="utf-8")
        print(f"reference: {args.out} ({nb_frames} frames x {nb_bands} bands from {args.wav})")


if __name__ == "__main__":
    SpeakerFbankReferenceGenerator().run()
