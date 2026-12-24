#!/usr/bin/env python3
"""Whisper turbo contract shared by the tools classes.

Token ids, geometry, waveform padding, decode-step inputs, grammar state,
loop-guard primitives, model-bundle token reading and the program pair loader
are exposed as class members; the scripts instantiate or call these classes
instead of re-declaring their own copies.
"""

from dataclasses import dataclass
import json
import os
import re
from pathlib import Path

import torch


class WhisperContract:
    SAMPLE_RATE = 16_000
    TARGET_SAMPLES = SAMPLE_RATE * 30
    WINDOW_MS = 30_000
    N_MELS = 128
    N_FFT = 400
    HOP = 160
    N_FRAMES = 3_000
    MAX_NEW_TOKENS = 224
    MAX_PROMPT_LENGTH = 4  # SOT + language + task + notimestamps
    CACHE_LENGTH = MAX_NEW_TOKENS + MAX_PROMPT_LENGTH

    SOT = 50258
    FR = 50265
    TRANSCRIBE = 50360
    NOTIMESTAMPS = 50364
    TS_BEGIN = 50365  # no_timestamps_token_id + 1
    EOS = 50257
    MAX_INITIAL_TIMESTAMP_INDEX = 50
    BEGIN_SUPPRESS_TOKENS = (220, 50257)
    MS_PER_TIMESTAMP = 20

    MODEL_DIR = 'fixtures-local/models/whisper-large-v3-turbo'

    @classmethod
    def resolve_program_path(cls, kind: str, default_variant: str) -> str:
        """TURBO_ENCODER_PTE / TURBO_STATE_PTE override, else the default variant path."""
        override = os.environ.get(f'TURBO_{kind.upper()}_PTE')
        if override:
            return override
        return f'fixtures-local/turbo_{kind}_xnnpack_{default_variant}.pte'

    @classmethod
    def build_prompt(cls, mode: str, conditioning: list[int] | None = None) -> list[int]:
        prompt = [cls.SOT, cls.FR, cls.TRANSCRIBE] + list(conditioning or [])
        if mode == 'notimestamps':
            prompt.append(cls.NOTIMESTAMPS)
        return prompt

    @classmethod
    def center_pad(cls, waveform: torch.Tensor, target_length: int | None = None) -> torch.Tensor:
        target = cls.TARGET_SAMPLES if target_length is None else target_length
        if waveform.shape[0] >= target:
            return waveform[:target].clone()
        padding_total = target - waveform.shape[0]
        left = padding_total // 2
        right = padding_total - left
        return torch.nn.functional.pad(waveform, (left, right))

    @classmethod
    def fit_window(cls, samples) -> torch.Tensor:
        """The TS engine pads the tail itself (FixedLengthBuffer.fit)."""
        waveform = torch.zeros(cls.TARGET_SAMPLES, dtype=torch.float32)
        take = min(len(samples), cls.TARGET_SAMPLES)
        waveform[:take] = torch.tensor(samples[:take])
        return waveform

    @staticmethod
    def read_wave(path):
        import soundfile as sf

        return sf.read(str(path), dtype='float32')

    @classmethod
    def read_window_waveform(cls, wav_path) -> torch.Tensor:
        samples, _ = cls.read_wave(wav_path)
        return cls.fit_window(samples)

    @staticmethod
    def sorted_window_paths(windows_dir: Path) -> list[Path]:
        return sorted(Path(windows_dir).glob('window_*.wav'))

    @staticmethod
    def window_number(wav_path: Path) -> int:
        return int(Path(wav_path).stem.split('_')[1])

    @classmethod
    def build_step_masks(cls, position: int) -> tuple[torch.Tensor, torch.Tensor]:
        write_mask = torch.zeros(cls.CACHE_LENGTH)
        write_mask[position] = 1.0
        active_mask = torch.zeros(cls.CACHE_LENGTH)
        active_mask[:position + 1] = 1.0
        return write_mask, active_mask

    @classmethod
    def step_inputs(cls, token: int, position: int) -> tuple[torch.Tensor, torch.Tensor, torch.Tensor, torch.Tensor]:
        write_mask, active_mask = cls.build_step_masks(position)
        current = torch.tensor([[token]], dtype=torch.int64)
        position_tensor = torch.tensor([[position]], dtype=torch.int64)
        return current, position_tensor, write_mask, active_mask

    @classmethod
    def execute_step(cls, step, token: int, position: int) -> torch.Tensor:
        return step.execute(list(cls.step_inputs(token, position)))[0].flatten()

    @classmethod
    def grammar_state(cls, generated: list[int], first_step: bool, ts_begin: int | None = None) -> list[int]:
        """decode_step_policy state before each choice: [last_is_ts, penult_is_ts,
        last_ts_id or -1, first_step, timestamps_mode]. With fewer than two
        generated tokens the penultimate one counts as a timestamp (HF semantics)."""
        boundary = cls.TS_BEGIN if ts_begin is None else ts_begin
        last_is_ts = 1 if generated and generated[-1] >= boundary else 0
        penult_is_ts = 1 if (len(generated) < 2 or generated[-2] >= boundary) else 0
        last_ts_id = max((token for token in generated if token >= boundary), default=-1)
        return [last_is_ts, penult_is_ts, last_ts_id, 1 if first_step else 0, 1]

    @staticmethod
    def block_repeats(sequence, block_length: int, repetitions: int) -> bool:
        required = block_length * repetitions
        if len(sequence) < required:
            return False
        for offset in range(block_length):
            reference = sequence[-1 - offset]
            for repetition in range(1, repetitions):
                if sequence[-1 - offset - repetition * block_length] != reference:
                    return False
        return True

    @classmethod
    def last_audio_ms(cls, stream, ts_begin: int | None = None) -> int | None:
        boundary = cls.TS_BEGIN if ts_begin is None else ts_begin
        timestamps = [token for token in stream if token >= boundary]
        if not timestamps:
            return None
        return (timestamps[-1] - boundary) * cls.MS_PER_TIMESTAMP

    @classmethod
    def read_suppress_tokens(cls, model_dir=None) -> list[int]:
        directory = Path(cls.MODEL_DIR if model_dir is None else model_dir)
        config = json.loads((directory / 'generation_config.json').read_text(encoding='utf-8'))
        return list(config['suppress_tokens'])

    @classmethod
    def read_token_ids(cls, model_dir=None) -> dict:
        """Token ids read from the model bundle, cross-checked against the constants above."""
        directory = Path(cls.MODEL_DIR if model_dir is None else model_dir)
        config = json.loads((directory / 'generation_config.json').read_text(encoding='utf-8'))
        added = json.loads((directory / 'added_tokens.json').read_text(encoding='utf-8'))
        timestamp_ids = [
            token_id for content, token_id in added.items() if re.fullmatch(r'<\|\d+\.\d{2}\|>', content)
        ]
        if not timestamp_ids:
            raise SystemExit('added_tokens.json carries no timestamp token')
        ts_begin = min(timestamp_ids)
        checks = {
            'SOT (decoder_start_token_id)': (config['decoder_start_token_id'], cls.SOT),
            'EOS (eos_token_id)': (config['eos_token_id'], cls.EOS),
            'notimestamps (no_timestamps_token_id)': (config['no_timestamps_token_id'], cls.NOTIMESTAMPS),
            'timestampBegin (added_tokens <|0.00|>)': (ts_begin, cls.TS_BEGIN),
            'maxInitialTimestampIndex': (config['max_initial_timestamp_index'], cls.MAX_INITIAL_TIMESTAMP_INDEX),
        }
        for label, (read, expected) in checks.items():
            if read != expected:
                raise SystemExit(f'{label}: config says {read}, contract hard-codes {expected} — refusing')
        return {
            'sot': config['decoder_start_token_id'],
            'fr': config['lang_to_id']['<|fr|>'],
            'transcribe': config['task_to_id']['transcribe'],
            'eos': config['eos_token_id'],
            'tsBegin': ts_begin,
            'suppress': list(config['suppress_tokens']),
        }


@dataclass(frozen=True)
class DecoderGeometry:
    d_model: int
    decoder_layers: int
    decoder_attention_heads: int
    max_source_positions: int
    head_dim: int
    cache_shape: tuple
    kv_shape: tuple

    @classmethod
    def from_config(cls, config) -> 'DecoderGeometry':
        head_dim = config.d_model // config.decoder_attention_heads
        return cls(
            d_model=config.d_model,
            decoder_layers=config.decoder_layers,
            decoder_attention_heads=config.decoder_attention_heads,
            max_source_positions=config.max_source_positions,
            head_dim=head_dim,
            cache_shape=(config.decoder_layers, 1, config.decoder_attention_heads, WhisperContract.CACHE_LENGTH, head_dim),
            kv_shape=(
                config.decoder_layers,
                2,
                1,
                config.decoder_attention_heads,
                config.max_source_positions,
                head_dim,
            ),
        )


class WhisperPrograms:
    """The exported turbo pair — encoder forward, state fill_cross_kv and
    decode_step — loaded once for a run."""

    def __init__(self, encoder, state_program) -> None:
        self.encoder = encoder
        self.state_program = state_program
        self.fill = state_program.load_method('fill_cross_kv')
        self.step = state_program.load_method('decode_step')

    @classmethod
    def load(cls, encoder_pte: str, state_pte: str, runtime=None) -> 'WhisperPrograms':
        if runtime is None:
            from executorch.runtime import Runtime

            runtime = Runtime.get()
        encoder = runtime.load_program(encoder_pte).load_method('forward')
        return cls(encoder, runtime.load_program(state_pte))

    @property
    def state_method_names(self) -> list[str]:
        return sorted(self.state_program.method_names)

    def load_state_method(self, name: str):
        return self.state_program.load_method(name)
