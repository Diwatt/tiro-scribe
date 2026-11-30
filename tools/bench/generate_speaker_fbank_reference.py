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


def load_samples(path: Path) -> list[int]:
    with wave.open(str(path), "rb") as handle:
        assert handle.getframerate() == 16000, f"expected 16 kHz, got {handle.getframerate()}"
        assert handle.getnchannels() == 1, f"expected mono, got {handle.getnchannels()}"
        assert handle.getsampwidth() == 2, f"expected 16-bit, got {handle.getsampwidth() * 8} bits"
        raw = handle.readframes(handle.getnframes())
    return [int.from_bytes(raw[index : index + 2], "little", signed=True) for index in range(0, len(raw), 2)]


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("wav", type=Path, help="16 kHz mono WAV input")
    parser.add_argument("--out", type=Path, required=True, help="reference JSON output")
    args = parser.parse_args()

    import torch  # noqa: PLC0415 — heavy import, only needed at run time
    import torchaudio  # noqa: PLC0415

    samples = load_samples(args.wav)
    waveform = torch.tensor(samples, dtype=torch.float32).unsqueeze(0) / 32768.0
    fbank = torchaudio.compliance.kaldi.fbank(
        waveform,
        sample_frequency=16000.0,
        num_mel_bins=80,
        frame_shift=10.0,
        frame_length=25.0,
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
            "sampleRateHz": 16000,
            "nbBands": nb_bands,
            "frameShiftMs": 10,
            "frameLengthMs": 25,
        },
        "nbFrames": nb_frames,
        "valuesBase64": payload,
    }
    args.out.write_text(json.dumps(reference), encoding="utf-8")
    print(f"reference: {args.out} ({nb_frames} frames x {nb_bands} bands from {args.wav})")


if __name__ == "__main__":
    main()
