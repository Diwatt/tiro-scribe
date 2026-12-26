#!/usr/bin/env python3
"""Parakeet-ultra bundle contract shared by the export and validation classes.

Bundle file list, checksum file format, mel window framing and the encoder
parity metric live here; both scripts read them from this class.
"""

import hashlib
from pathlib import Path

import numpy as np
import torch


class ParakeetBundle:
    MODEL_ID = 'moondream/parakeet-ultra'
    PROCESSOR_ID = 'nvidia/parakeet-tdt-0.6b-v3'
    WINDOW_FRAMES = 2800
    SAMPLE_RATE_HZ = 16_000
    BUNDLE_FILES = ('encoder.pte', 'decoder.pte', 'joint.pte', 'tokenizer.json', 'generation_config.json')
    CHECKSUM_FILE = 'parakeet-ultra-artifacts.sha256'

    def __init__(self, bundle_dir) -> None:
        self.bundle_dir = Path(bundle_dir)

    @classmethod
    def mel_window(cls, processor, samples) -> tuple[torch.Tensor, int]:
        """Front-end features padded to the fixed WINDOW_FRAMES encoder input."""
        inputs = processor([samples], sampling_rate=cls.SAMPLE_RATE_HZ, return_tensors='pt')
        mel = inputs.input_features
        frames = torch.zeros(1, cls.WINDOW_FRAMES, mel.shape[2], dtype=torch.float32)
        take = min(mel.shape[1], cls.WINDOW_FRAMES)
        frames[:, :take, :] = mel[:, :take, :]
        return frames, take

    @classmethod
    def read_mel_window(cls, processor, wav_path) -> torch.Tensor:
        import soundfile as sf

        samples, sample_rate = sf.read(str(wav_path), dtype='float32')
        inputs = processor([samples], sampling_rate=sample_rate, return_tensors='pt')
        mel = inputs.input_features
        frames = torch.zeros(1, cls.WINDOW_FRAMES, mel.shape[2], dtype=torch.float32)
        take = min(mel.shape[1], cls.WINDOW_FRAMES)
        frames[:, :take, :] = mel[:, :take, :]
        return frames

    @staticmethod
    def encoder_parity(output: torch.Tensor, reference: torch.Tensor) -> tuple[float, float]:
        cosine = float(torch.nn.functional.cosine_similarity(output.reshape(1, -1), reference.reshape(1, -1)))
        max_abs = float(np.max(np.abs(output.numpy() - reference.numpy())))
        return cosine, max_abs

    def write_checksums(self, file_names=BUNDLE_FILES) -> Path:
        lines = []
        for name in file_names:
            digest = hashlib.sha256((self.bundle_dir / name).read_bytes()).hexdigest()
            lines.append(f'{digest}  {name}\n')
        checksum_path = self.bundle_dir / self.CHECKSUM_FILE
        checksum_path.write_text(''.join(lines), encoding='utf-8')
        return checksum_path

    def verify_checksums(self, file_names=BUNDLE_FILES) -> None:
        checksum_path = self.bundle_dir / self.CHECKSUM_FILE
        lines = [line.strip() for line in checksum_path.read_text(encoding='utf-8').splitlines() if line.strip()]
        declared = {}
        for line in lines:
            digest, name = line.split(maxsplit=1)
            declared[name.strip()] = digest
        missing = [name for name in file_names if name not in declared]
        if missing:
            raise SystemExit(f'checksum file does not cover: {", ".join(missing)}')
        for name in file_names:
            actual = hashlib.sha256((self.bundle_dir / name).read_bytes()).hexdigest()
            if actual != declared[name]:
                raise SystemExit(f'SHA-256 mismatch for {name}: {actual} != {declared[name]}')
