#!/usr/bin/env python3
"""Export moondream/parakeet-ultra to ExecuTorch XNNPACK (int8 8da8w).

Reproducible bundle for the ParakeetUltraEngine (no Whisper file is touched):

  encoder.pte           int8 8da8w (torchao Int8DynamicActivationIntxWeightConfig,
                        int8 per-channel weights, quantized on the source module before
                        export — the Whisper 8da8w-v2 encode recipe)
  decoder.pte           fp32 XNNPACK decoder step (LSTM states explicit)
  joint.pte             fp32 XNNPACK TDT joint network
  tokenizer.json        SentencePiece tokenizer of the model
  generation_config.json TDT constants (ids 8192 / 2 / 3, durations, geometry)

The decoder step and the joint stay fp32: 70 MB together, negligible next to the
encoder. The checksum file lists the 5 bundle files and verifies with
`shasum -a 256 -c parakeet-ultra-artifacts.sha256` from the bundle directory.

Divergence from the upstream ExecuTorch example
(`executorch.examples.models.parakeet.export_parakeet_tdt`): upstream takes the
NeMo .nemo model and bundles preprocessor+encoder / decoder_step+joint; this
exporter keeps moondream/parakeet-ultra through HF AutoModelForTDT and the three
separate programs our Swift/Kotlin engines load (host mel via the HF processor,
our generation_config.json and SHA manifest). The int8 recipe follows
torchao/optimum (Int8DynamicActivationIntxWeightConfig + AddmmToLinearTransform).

Usage (heavy: run through pnpm heavy):
  pnpm heavy export-parakeet-ultra 40 tools/.venv/bin/python \
    tools/export/export_parakeet_ultra_pte.py
"""

import argparse
import json
import shutil
import time
from pathlib import Path

import numpy as np
import torch
from huggingface_hub import hf_hub_download
from transformers import AutoModelForTDT, AutoProcessor, GenerationConfig

from parakeet_bundle import ParakeetBundle


class EncoderGraph(torch.nn.Module):
    def __init__(self, model):
        super().__init__()
        self.encoder = model.encoder
        self.projector = model.encoder_projector

    def forward(self, input_features):
        encoded = self.encoder(input_features)
        if isinstance(encoded, tuple):
            encoded = encoded[0]
        hidden = encoded.last_hidden_state if hasattr(encoded, 'last_hidden_state') else encoded
        return self.projector(hidden)


class DecoderStepGraph(torch.nn.Module):
    def __init__(self, decoder):
        super().__init__()
        self.embedding = decoder.embedding
        self.lstm = decoder.lstm
        self.decoder_projector = decoder.decoder_projector

    def forward(self, input_ids, h, c):
        embedded = self.embedding(input_ids)
        lstm_out, (h_next, c_next) = self.lstm(embedded, (h, c))
        return self.decoder_projector(lstm_out), h_next, c_next


class JointGraph(torch.nn.Module):
    def __init__(self, joint):
        super().__init__()
        self.joint = joint

    def forward(self, pred_state, enc_frame):
        return self.joint(pred_state, enc_frame)


class ParakeetUltraExporter:
    REPO_ROOT = Path(__file__).resolve().parents[2]
    CALIBRATION_CLIPS = (
        'fixtures-local/podcast_windows/source/window_01.wav',
        'fixtures-local/podcast_windows/source/window_05.wav',
    )
    EXPECTED_TDT = {
        'vocab_size': 8193,
        'blank_token_id': 8192,
        'decoder_start_token_id': 8192,
        'pad_token_id': 2,
        'eos_token_id': 3,
        'durations': [0, 1, 2, 3, 4],
        'subsampling_factor': 8,
    }

    @staticmethod
    def log(message):
        print(f'[parakeet-ultra] {message}', flush=True)

    def build_encoder_program(self, graph, sample_frames, output_path):
        from torchao.quantization import MappingType, quantize_
        from torchao.quantization.granularity import PerAxis
        from torchao.quantization.quant_api import Int8DynamicActivationIntxWeightConfig

        quantize_(
            graph,
            Int8DynamicActivationIntxWeightConfig(
                weight_dtype=torch.int8,
                weight_granularity=PerAxis(axis=0),
                weight_mapping_type=MappingType.SYMMETRIC,
            ),
        )
        quantized = [name for name, parameter in graph.named_parameters() if type(parameter) is not torch.Tensor]
        if not quantized:
            raise SystemExit('the encoder quantize_ call was a no-op')
        self.log(f'quantized {len(quantized)} weight tensors')

        from executorch.backends.transforms.addmm_mm_to_linear import AddmmToLinearTransform
        from executorch.backends.xnnpack.partition.xnnpack_partitioner import XnnpackPartitioner
        from executorch.exir import EdgeCompileConfig, to_edge_transform_and_lower

        exported = torch.export.export(graph, (sample_frames,), strict=False)
        edge = to_edge_transform_and_lower(
            exported,
            partitioner=[XnnpackPartitioner()],
            compile_config=EdgeCompileConfig(
                _check_ir_validity=False,
                _core_aten_ops_exception_list=[torch.ops.aten.linear.default],
            ),
            transform_passes=[AddmmToLinearTransform()],
        )
        program = edge.to_executorch()
        output_path.write_bytes(program.buffer)
        self.log(f'encoder.pte: {len(program.buffer) / 1e6:.1f} MB')

        return len(program.buffer)

    def build_decoder_program(self, model, token, h0, c0, output_path):
        from executorch.backends.xnnpack.partition.xnnpack_partitioner import XnnpackPartitioner
        from executorch.exir import to_edge_transform_and_lower

        graph = DecoderStepGraph(model.decoder)
        graph.eval()
        with torch.no_grad():
            reference_pred, _, _ = graph(token, h0, c0)
        exported = torch.export.export(graph, (token, h0, c0))
        edge = to_edge_transform_and_lower(exported, partitioner=[XnnpackPartitioner()])
        program = edge.to_executorch()
        output_path.write_bytes(program.buffer)
        self.log(f'decoder.pte: {len(program.buffer) / 1e6:.1f} MB')

        return reference_pred, len(program.buffer)

    def build_joint_program(self, model, reference_pred, output_path):
        from executorch.backends.xnnpack.partition.xnnpack_partitioner import XnnpackPartitioner
        from executorch.exir import to_edge_transform_and_lower

        enc_frame = torch.randn(1, 1, 640)
        graph = JointGraph(model.joint)
        graph.eval()
        with torch.no_grad():
            reference_logits = graph(reference_pred, enc_frame)
        exported = torch.export.export(graph, (reference_pred, enc_frame))
        edge = to_edge_transform_and_lower(exported, partitioner=[XnnpackPartitioner()])
        program = edge.to_executorch()
        output_path.write_bytes(program.buffer)
        self.log(f'joint.pte: {len(program.buffer) / 1e6:.1f} MB')

        return enc_frame, reference_logits, len(program.buffer)

    def build_generation_config(self, model, model_id):
        config = model.config
        generation = model.generation_config
        values = {
            'model': model_id,
            'architecture': type(model).__name__,
            'vocab_size': int(config.vocab_size),
            'blank_token_id': int(config.blank_token_id),
            'decoder_start_token_id': int(generation.decoder_start_token_id),
            'pad_token_id': int(config.pad_token_id),
            'eos_token_id': int(generation.eos_token_id),
            'suppress_tokens': [int(token) for token in (generation.suppress_tokens or [])],
            'durations': [int(duration) for duration in config.durations],
            'max_symbols_per_step': int(config.max_symbols_per_step),
            'num_decoder_layers': int(config.num_decoder_layers),
            'decoder_hidden_size': int(config.decoder_hidden_size),
            'subsampling_factor': int(config.encoder_config.subsampling_factor),
            'frame_ms': 10 * int(config.encoder_config.subsampling_factor),
            'mel_window_frames': ParakeetBundle.WINDOW_FRAMES,
            'num_mel_bins': int(config.encoder_config.num_mel_bins),
            'sample_rate_hz': ParakeetBundle.SAMPLE_RATE_HZ,
        }
        for key, expected in self.EXPECTED_TDT.items():
            if values[key] != expected:
                raise SystemExit(f'Unexpected TDT constant {key}: {values[key]!r} (expected {expected!r})')

        return values

    def copy_tokenizer(self, model_id, processor_id, output_path):
        for repo_id in (model_id, processor_id):
            try:
                source = hf_hub_download(repo_id, 'tokenizer.json')
            except Exception:
                continue
            shutil.copyfile(source, output_path)
            self.log(f'tokenizer.json copied from {repo_id} ({output_path.stat().st_size / 1e6:.2f} MB)')

            return
        raise SystemExit(f'No tokenizer.json found in {model_id} or {processor_id}')

    def validate_runtime(self, encoder_path, decoder_path, joint_path, frames_by_clip, references, token, h0, c0,
                         reference_pred, enc_frame, reference_logits):
        from executorch.runtime import Runtime

        runtime = Runtime.get()
        encoder = runtime.load_program(str(encoder_path)).load_method('forward')
        parity = {}
        for clip_name, frames in frames_by_clip.items():
            output = torch.as_tensor(np.asarray(encoder.execute([frames])[0]))
            reference = references[clip_name]
            cosine, max_abs = ParakeetBundle.encoder_parity(output, reference)
            parity[clip_name] = {'cosine': round(cosine, 6), 'maxAbsDiff': round(max_abs, 5), 'shape': list(output.shape)}
            self.log(f'encoder int8 vs fp32 {clip_name}: cosine {cosine:.6f} max abs {max_abs:.4f}')
            if cosine < 0.99:
                raise SystemExit(f'Encoder cosine below 0.99 on {clip_name}: {cosine:.6f}')

        decoder = runtime.load_program(str(decoder_path)).load_method('forward')
        decoder_out = decoder.execute([token, h0, c0])
        decoder_pred = torch.tensor(np.asarray(decoder_out[0]))
        decoder_diff = float(torch.max(torch.abs(decoder_pred - reference_pred)))
        joint = runtime.load_program(str(joint_path)).load_method('forward')
        joint_out = joint.execute([reference_pred, enc_frame])
        joint_logits = torch.tensor(np.asarray(joint_out[0]))
        joint_diff = float(torch.max(torch.abs(joint_logits - reference_logits)))
        self.log(f'decoder runtime diff {decoder_diff:.3e} | joint runtime diff {joint_diff:.3e}')

        return parity, decoder_diff, joint_diff

    def run(self) -> None:
        parser = argparse.ArgumentParser(description=__doc__)
        parser.add_argument('--model-id', default=ParakeetBundle.MODEL_ID)
        parser.add_argument('--processor-id', default=ParakeetBundle.PROCESSOR_ID)
        parser.add_argument('--output-dir', default=str(self.REPO_ROOT / 'fixtures-local' / 'parakeet-ultra-int8'))
        args = parser.parse_args()

        output_dir = Path(args.output_dir)
        output_dir.mkdir(parents=True, exist_ok=True)
        started = time.perf_counter()
        model = AutoModelForTDT.from_pretrained(args.model_id, dtype=torch.float32)
        model.eval()
        model.generation_config = GenerationConfig.from_pretrained(args.processor_id)
        processor = AutoProcessor.from_pretrained(args.processor_id)
        load_seconds = time.perf_counter() - started
        self.log(f'model loaded in {load_seconds:.2f}s | start token {model.generation_config.decoder_start_token_id}')

        frames_by_clip = {
            Path(relative).stem: ParakeetBundle.read_mel_window(processor, self.REPO_ROOT / relative)
            for relative in self.CALIBRATION_CLIPS
        }
        sample_frames = next(iter(frames_by_clip.values()))
        graph = EncoderGraph(model)
        graph.eval()
        with torch.no_grad():
            references = {name: graph(frames) for name, frames in frames_by_clip.items()}
        self.log(f'fp32 encoder output: {tuple(next(iter(references.values())).shape)}')

        encoder_path = output_dir / 'encoder.pte'
        decoder_path = output_dir / 'decoder.pte'
        joint_path = output_dir / 'joint.pte'
        encoder_bytes = self.build_encoder_program(graph, sample_frames, encoder_path)

        lstm = model.decoder.lstm
        h0 = torch.zeros(lstm.num_layers, 1, lstm.hidden_size)
        c0 = torch.zeros(lstm.num_layers, 1, lstm.hidden_size)
        token = torch.tensor([[model.generation_config.decoder_start_token_id]], dtype=torch.long)
        reference_pred, decoder_bytes = self.build_decoder_program(model, token, h0, c0, decoder_path)
        enc_frame, reference_logits, joint_bytes = self.build_joint_program(model, reference_pred, joint_path)

        generation_config = self.build_generation_config(model, args.model_id)
        (output_dir / 'generation_config.json').write_text(
            json.dumps(generation_config, indent=2) + '\n', encoding='utf-8'
        )
        self.copy_tokenizer(args.model_id, args.processor_id, output_dir / 'tokenizer.json')
        bundle = ParakeetBundle(output_dir)
        checksum_path = bundle.write_checksums(ParakeetBundle.BUNDLE_FILES)
        self.log(f'checksums written to {checksum_path.name} ({len(ParakeetBundle.BUNDLE_FILES)} files)')

        parity, decoder_diff, joint_diff = self.validate_runtime(
            encoder_path, decoder_path, joint_path, frames_by_clip, references,
            token, h0, c0, reference_pred, enc_frame, reference_logits,
        )
        report = {
            'model': args.model_id,
            'processor': args.processor_id,
            'recipe': 'torchao Int8DynamicActivationIntxWeightConfig(int8, PerAxis(0), SYMMETRIC) + AddmmToLinearTransform + XnnpackPartitioner',
            'loadSeconds': round(load_seconds, 2),
            'artifacts': {
                'encoder': {'file': 'encoder.pte', 'bytes': encoder_bytes},
                'decoder': {'file': 'decoder.pte', 'bytes': decoder_bytes},
                'joint': {'file': 'joint.pte', 'bytes': joint_bytes},
                'tokenizer': {'file': 'tokenizer.json', 'bytes': (output_dir / 'tokenizer.json').stat().st_size},
                'generationConfig': {'file': 'generation_config.json', 'bytes': (output_dir / 'generation_config.json').stat().st_size},
                'totalBytes': sum((output_dir / name).stat().st_size for name in ParakeetBundle.BUNDLE_FILES),
            },
            'generationConfig': generation_config,
            'parityEncoderInt8VsFp32': parity,
            'decoderRuntimeMaxAbsDiff': decoder_diff,
            'jointRuntimeMaxAbsDiff': joint_diff,
        }
        (output_dir / 'export_report.json').write_text(json.dumps(report, indent=2) + '\n', encoding='utf-8')
        self.log(f'done in {time.perf_counter() - started:.1f}s -> {output_dir}')


if __name__ == '__main__':
    ParakeetUltraExporter().run()
