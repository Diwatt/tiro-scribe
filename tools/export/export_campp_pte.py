#!/usr/bin/env python3
"""Export CAM++ (3D-Speaker VoxCeleb) to ExecuTorch XNNPACK with a fixed time axis.

The dynamic ONNX (`voxceleb_CAM++.onnx`, input `feats [B, T, 80]`) is first
frozen to a fixed `T` by onnxsim (`campp_static_T{T}.onnx`), then converted to
Torch through onnx2torch and lowered with the XNNPACK partitioner. The app
contract (`SpeakerId.FIXED_TIME_FRAMES`) consumes the exported `encoder.pte`
with `[1, T, 80]` mel frames; windowing and mean-normalisation stay in TS.

The frozen graph is numerically equivalent to the dynamic ONNX evaluated at the
same `T` (cosine >= 0.999 asserted). The script writes the PTE plus a
`speaker-id-artifacts.sha256` checksum file for the catalogue.

Usage (heavy: run through pnpm heavy):
  pnpm heavy export-campp 40 /tmp/vad-speaker-bench-mac/.venv/bin/python \
    tools/export/export_campp_pte.py --frames 250
"""

import argparse
import hashlib
import json
import time
from pathlib import Path

import numpy as np
import onnx
import onnxruntime as ort
import torch


class CamppExporter:
    REPO_ROOT = Path(__file__).resolve().parents[2]
    FIXTURES_DIR = REPO_ROOT / 'fixtures-local' / 'speaker_id'
    DEFAULT_SOURCE = FIXTURES_DIR / 'voxceleb_CAM++.onnx'
    DEFAULT_PTE = FIXTURES_DIR / 'voxceleb_CAM++_xnnpack.pte'
    DEFAULT_STATIC = FIXTURES_DIR / 'campp_static_T{frames}.onnx'
    CHECKSUM_FILE = 'speaker-id-artifacts.sha256'
    NUM_MEL_BINS = 80
    EXPORT_SEED = 42
    PARITY_MIN_COSINE = 0.999
    PARITY_SAMPLES = 3

    @staticmethod
    def log(message):
        print(f'[campp-export] {message}', flush=True)

    def freeze_static_onnx(self, source_path, frames, static_path):
        model = onnx.load(str(source_path))
        model_simplified, check = onnxsim_simplify(model, frames)
        if not check:
            raise SystemExit('onnx-simplifier failed to freeze the CAM++ time axis')
        onnx.checker.check_model(model_simplified)
        static_path.parent.mkdir(parents=True, exist_ok=True)
        onnx.save(model_simplified, str(static_path))
        self.log(f'static ONNX saved: {static_path.name} (T={frames})')

        return static_path

    def build_torch_model(self, static_path):
        from onnx2torch import convert
        from onnx2torch.node_converters import registry as converter_registry
        from onnx2torch.node_converters.reshape import OnnxReshape
        from onnx2torch.node_converters.slice import OnnxSlice, _do_slice, _get_slices
        from onnx2torch.node_converters.squeeze import OnnxSqueezeStaticAxes
        from onnx2torch.onnx_graph import OnnxGraph
        from onnx2torch.onnx_node import OnnxNode
        from onnx2torch.utils.common import OperationConverterResult, onnx_mapping_from_node

        class StaticReshape(torch.nn.Module):
            def __init__(self, target_shape):
                super().__init__()
                self.target_shape = [int(size) for size in target_shape]

            def forward(self, input_tensor, _shape=None):
                return torch.reshape(input_tensor, self.target_shape)

        def _convert_reshape(node, graph):
            shape_name = node.input_values[1]
            if shape_name in graph.initializers:
                target = graph.initializers[shape_name].to_numpy().flatten().tolist()
                return OperationConverterResult(
                    torch_module=StaticReshape(target),
                    onnx_mapping=onnx_mapping_from_node(node=node),
                )

            return OperationConverterResult(torch_module=OnnxReshape(), onnx_mapping=onnx_mapping_from_node(node=node))

        for version in (5, 13, 14):
            converter_registry._CONVERTER_REGISTRY[
                converter_registry.OperationDescription(domain='', operation_type='Reshape', version=version)
            ] = _convert_reshape

        class StaticExpand(torch.nn.Module):
            def __init__(self, target_shape):
                super().__init__()
                self.target_shape = [int(size) for size in target_shape]

            def forward(self, input_tensor, _shape=None):
                ones = torch.ones(self.target_shape, dtype=input_tensor.dtype, device=input_tensor.device)
                return input_tensor * ones

        def _convert_expand(node, graph):
            shape_name = node.input_values[1]
            if shape_name in graph.initializers:
                target = graph.initializers[shape_name].to_numpy().flatten().tolist()
                return OperationConverterResult(
                    torch_module=StaticExpand(target),
                    onnx_mapping=onnx_mapping_from_node(node=node),
                )
            raise NotImplementedError(f'Expand with non-constant shape: {shape_name}')

        for version in (8, 13):
            converter_registry._CONVERTER_REGISTRY[
                converter_registry.OperationDescription(domain='', operation_type='Expand', version=version)
            ] = _convert_expand

        class StaticSlice(torch.nn.Module):
            def __init__(self, starts, ends, axes, steps):
                super().__init__()
                to_tensor = lambda array: torch.from_numpy(np.ascontiguousarray(array)) if array is not None else None
                self._flip_dims, self._pos_slices, self._neg_slices = _get_slices(
                    to_tensor(starts), to_tensor(ends), to_tensor(axes), to_tensor(steps)
                )

            def forward(self, input_tensor, *_ignored):
                return _do_slice(input_tensor, self._flip_dims, self._pos_slices, self._neg_slices)

        def _convert_slice(node, graph):
            names = node.input_values
            starts_name, ends_name = names[1], names[2]
            axes_name = names[3] if len(names) > 3 and names[3] else None
            steps_name = names[4] if len(names) > 4 and names[4] else None
            if starts_name in graph.initializers and ends_name in graph.initializers:
                axes = graph.initializers[axes_name].to_numpy() if axes_name and axes_name in graph.initializers else None
                steps = graph.initializers[steps_name].to_numpy() if steps_name and steps_name in graph.initializers else None
                return OperationConverterResult(
                    torch_module=StaticSlice(
                        graph.initializers[starts_name].to_numpy(),
                        graph.initializers[ends_name].to_numpy(),
                        axes,
                        steps,
                    ),
                    onnx_mapping=onnx_mapping_from_node(node=node),
                )

            return OperationConverterResult(torch_module=OnnxSlice(), onnx_mapping=onnx_mapping_from_node(node=node))

        for version in (10, 11, 13):
            converter_registry._CONVERTER_REGISTRY[
                converter_registry.OperationDescription(domain='', operation_type='Slice', version=version)
            ] = _convert_slice

        class StaticSqueeze(torch.nn.Module):
            def __init__(self, axes):
                super().__init__()
                self.inner = OnnxSqueezeStaticAxes(axes=axes)

            def forward(self, input_tensor, *_ignored):
                return self.inner(input_tensor)

        def _convert_squeeze(node, graph):
            axes_name = node.input_values[1] if len(node.input_values) > 1 else None
            if axes_name and axes_name in graph.initializers:
                axes = graph.initializers[axes_name].to_numpy().flatten().tolist()
                return OperationConverterResult(
                    torch_module=StaticSqueeze(axes=axes),
                    onnx_mapping=onnx_mapping_from_node(node=node),
                )
            raise NotImplementedError(f'Squeeze with non-constant axes: {axes_name}')

        for version in (13, 21):
            converter_registry._CONVERTER_REGISTRY[
                converter_registry.OperationDescription(domain='', operation_type='Squeeze', version=version)
            ] = _convert_squeeze

        model = convert(onnx.load(str(static_path)))
        model.eval()

        return model

    def export_pte(self, model, frames, pte_path):
        from executorch.backends.xnnpack.partition.xnnpack_partitioner import XnnpackPartitioner
        from executorch.exir import to_edge_transform_and_lower

        torch._dynamo.config.cache_size_limit = 256
        example = torch.randn(1, frames, self.NUM_MEL_BINS)
        exported = torch.export.export(model, (example,))
        self.log('torch.export OK')
        edge = to_edge_transform_and_lower(exported, partitioner=[XnnpackPartitioner()])
        self.log('XNNPACK lowering OK')
        program = edge.to_executorch()
        pte_path.parent.mkdir(parents=True, exist_ok=True)
        pte_path.write_bytes(program.buffer)
        self.log(f'PTE saved: {pte_path.name} ({pte_path.stat().st_size} bytes)')

        return pte_path

    def validate_parity(self, source_path, pte_path, frames):
        from executorch.runtime import Runtime

        dynamic_session = ort.InferenceSession(str(source_path), providers=['CPUExecutionProvider'])
        method = Runtime.get().load_program(str(pte_path)).load_method('forward')
        rng = np.random.default_rng(self.EXPORT_SEED)
        cosines = []
        max_abs_diffs = []
        et_latencies_ms = []
        ort_latencies_ms = []
        for _ in range(self.PARITY_SAMPLES):
            features = (rng.standard_normal((1, frames, self.NUM_MEL_BINS)) * 0.1).astype(np.float32)
            started = time.perf_counter()
            reference = dynamic_session.run(None, {'feats': features})[0].reshape(-1)
            ort_latencies_ms.append((time.perf_counter() - started) * 1000)
            started = time.perf_counter()
            candidate = method.execute([torch.from_numpy(features)])[0].numpy().reshape(-1)
            et_latencies_ms.append((time.perf_counter() - started) * 1000)
            denominator = float(np.linalg.norm(reference) * np.linalg.norm(candidate))
            cosine = float(np.dot(reference, candidate)) / denominator if denominator > 0 else float('nan')
            cosines.append(cosine)
            max_abs_diffs.append(float(np.max(np.abs(reference - candidate))))
        min_cosine = min(cosines)
        self.log(f'ORT vs ET cosine min {min_cosine:.6f} | max abs diff {max(max_abs_diffs):.6f}')
        if min_cosine < self.PARITY_MIN_COSINE:
            raise SystemExit(f'CAM++ PTE parity below {self.PARITY_MIN_COSINE}: cosine {min_cosine:.6f}')

        return {
            'minCosine': round(min_cosine, 8),
            'maxAbsDiff': round(max(max_abs_diffs), 8),
            'ortMedianMs': round(sorted(ort_latencies_ms)[len(ort_latencies_ms) // 2], 2),
            'etMedianMs': round(sorted(et_latencies_ms)[len(et_latencies_ms) // 2], 2),
        }

    def write_checksums(self, pte_path, config_path):
        lines = []
        for path in (pte_path, config_path):
            if not path.exists():
                continue
            digest = hashlib.sha256(path.read_bytes()).hexdigest()
            lines.append(f'{digest}  {path.name}\n')
        checksum_path = pte_path.parent / self.CHECKSUM_FILE
        checksum_path.write_text(''.join(lines), encoding='utf-8')
        self.log(f'checksums written to {checksum_path.name}')

        return checksum_path

    def run(self):
        parser = argparse.ArgumentParser(description=__doc__)
        parser.add_argument('--frames', type=int, default=250)
        parser.add_argument('--source', default=str(self.DEFAULT_SOURCE))
        parser.add_argument('--static-output', default='')
        parser.add_argument('--pte-output', default=str(self.DEFAULT_PTE))
        args = parser.parse_args()

        started = time.perf_counter()
        torch.manual_seed(self.EXPORT_SEED)
        np.random.seed(self.EXPORT_SEED)
        source_path = Path(args.source)
        pte_path = Path(args.pte_output)
        static_path = (
            Path(args.static_output)
            if args.static_output
            else Path(str(self.DEFAULT_STATIC).format(frames=args.frames))
        )
        self.freeze_static_onnx(source_path, args.frames, static_path)
        model = self.build_torch_model(static_path)
        self.log(f'onnx2torch OK, params: {sum(parameter.numel() for parameter in model.parameters())}')
        self.export_pte(model, args.frames, pte_path)
        parity = self.validate_parity(source_path, pte_path, args.frames)
        checksum_path = self.write_checksums(pte_path, self.FIXTURES_DIR / 'config.yaml')
        report = {
            'frames': args.frames,
            'staticOnnx': static_path.name,
            'pte': {
                'file': pte_path.name,
                'bytes': pte_path.stat().st_size,
                'sha256': hashlib.sha256(pte_path.read_bytes()).hexdigest(),
            },
            'parity': parity,
            'checksumFile': checksum_path.name,
            'exportSeconds': round(time.perf_counter() - started, 2),
        }
        self.log(f'export report: {json.dumps(report)}')


def onnxsim_simplify(model, frames):
    import onnxsim

    return onnxsim.simplify(model, overwrite_input_shapes={'feats': [1, frames, CamppExporter.NUM_MEL_BINS]})


if __name__ == '__main__':
    CamppExporter().run()
