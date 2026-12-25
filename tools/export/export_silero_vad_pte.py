#!/usr/bin/env python3
"""Export the Silero VAD 16 kHz ONNX graph to ExecuTorch XNNPACK.

Target graph: `silero_vad_16k_op15.onnx` from snakers4/silero-vad v6.3
(opset 15, inputs `input [batch, sequence]`, `state [2, batch, 128]`, `sr`).
`sr` is folded into a constant 16000 initializer so the exported program keeps
the app contract of two inputs (`input` = 64-sample context + 512-sample window,
`state`) and returns `(output, stateN)`. The program is validated against the
original ORT graph (with `sr`), then smoke-tested on speech and silence.

Usage (heavy: run through pnpm heavy):
  pnpm heavy export-vad 40 /tmp/vad-speaker-bench-mac/.venv/bin/python \
    tools/export/export_silero_vad_pte.py --verify-source-sha 59892301a48e373121ff29ef512598b4e5ff7ebba1a461e05d490fb3c21b354b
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
from onnx import numpy_helper


class SileroVadExporter:
    REPO_ROOT = Path(__file__).resolve().parents[2]
    FIXTURES_DIR = REPO_ROOT / 'fixtures-local' / 'vad'
    DEFAULT_SOURCE = FIXTURES_DIR / 'silero_vad_16k_op15.onnx'
    DEFAULT_FLAT = FIXTURES_DIR / 'silero_vad_16k_op15_flat.onnx'
    DEFAULT_PTE = FIXTURES_DIR / 'silero_vad_v63_xnnpack.pte'
    CHECKSUM_FILE = 'vad-artifacts.sha256'
    SAMPLE_RATE_HZ = 16000
    WINDOW_SAMPLES = 512
    CONTEXT_SAMPLES = 64
    PROGRAM_SAMPLES = CONTEXT_SAMPLES + WINDOW_SAMPLES
    HIDDEN_SIZE = 128
    SEED = 42
    PARITY_SAMPLES = 3
    PARITY_RELATIVE_MAX = 1e-4

    @staticmethod
    def log(message):
        print(f'[vad-export] {message}', flush=True)

    def fold_sample_rate(self, source_path, flat_path, expected_sha):
        source_bytes = source_path.read_bytes()
        source_sha = hashlib.sha256(source_bytes).hexdigest()
        if expected_sha and source_sha != expected_sha:
            raise SystemExit(f'VAD source SHA-256 mismatch: {source_sha} != {expected_sha}')
        model = onnx.load(str(source_path))
        graph = model.graph
        if any(node.op_type == 'If' for node in graph.node):
            raise SystemExit('source graph still carries an If branch: pass an already flattened 16 kHz graph')
        sr_inputs = [index for index, value in enumerate(graph.input) if value.name == 'sr']
        if len(sr_inputs) == 1:
            del graph.input[sr_inputs[0]]
            graph.initializer.append(
                numpy_helper.from_array(np.array(self.SAMPLE_RATE_HZ, dtype=np.int64), name='sr')
            )
        elif len(sr_inputs) > 1:
            raise SystemExit('source graph declares more than one sr input')
        self.promote_constants(graph)
        import onnxsim

        model, check = onnxsim.simplify(
            model,
            overwrite_input_shapes={
                'input': [1, self.PROGRAM_SAMPLES],
                'state': [2, 1, self.HIDDEN_SIZE],
            },
        )
        if not check:
            raise SystemExit('onnx-simplifier failed to fold the VAD graph shapes')
        onnx.checker.check_model(model)
        flat_path.parent.mkdir(parents=True, exist_ok=True)
        onnx.save(model, str(flat_path))
        self.log(f'folded ONNX saved: {flat_path.name} (source sha {source_sha[:12]})')

        return flat_path, source_sha

    def promote_constants(self, graph):
        kept = []
        for node in graph.node:
            tensor = next((attribute.t for attribute in node.attribute if attribute.name == 'value'), None)
            if node.op_type == 'Constant' and len(node.output) == 1 and tensor is not None:
                initializer = onnx.TensorProto()
                initializer.CopyFrom(tensor)
                initializer.name = node.output[0]
                graph.initializer.append(initializer)
                continue
            kept.append(node)
        del graph.node[:]
        graph.node.extend(kept)

    def build_torch_model(self, flat_path):
        from onnx2torch import convert
        from onnx2torch.node_converters import registry as converter_registry
        from onnx2torch.node_converters.gather import OnnxGather
        from onnx2torch.node_converters.pad import OnnxPadDynamic, OnnxPadStatic, _onnx_to_torch_mode
        from onnx2torch.node_converters.reduce import OnnxReduceStaticAxes
        from onnx2torch.node_converters.reshape import OnnxReshape
        from onnx2torch.node_converters.slice import OnnxSlice, _do_slice, _get_slices
        from onnx2torch.node_converters.split import OnnxSplit13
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

        class StaticPad(torch.nn.Module):
            def __init__(self, torch_pads, mode, constant_value):
                super().__init__()
                self.torch_pads = torch_pads
                self.mode = mode
                self.constant_value = constant_value

            @classmethod
            def create_from_onnx_params(cls, onnx_pads, onnx_mode, constant_value):
                mode = _onnx_to_torch_mode(onnx_mode)
                middle = len(onnx_pads) // 2
                begins, ends = onnx_pads[:middle][::-1], onnx_pads[middle:][::-1]
                torch_pads = [value for begin, end in zip(begins, ends) for value in (begin, end)]
                while len(torch_pads) > 2 and torch_pads[-1] == 0 and torch_pads[-2] == 0:
                    torch_pads = torch_pads[:-2]

                return cls(torch_pads=torch_pads, mode=mode, constant_value=constant_value)

            def forward(self, input_tensor, *_ignored):
                return torch.nn.functional.pad(input_tensor, self.torch_pads, mode=self.mode, value=self.constant_value)

        def _convert_pad(node, graph):
            pads_name = node.input_values[1]
            if pads_name in graph.initializers:
                onnx_pads = graph.initializers[pads_name].to_numpy().flatten().tolist()
                constant_value = 0.0
                if len(node.input_values) > 2:
                    constant_name = node.input_values[2]
                    if constant_name and constant_name in graph.initializers:
                        constant_value = float(graph.initializers[constant_name].to_numpy().flatten()[0])
                return OperationConverterResult(
                    torch_module=StaticPad.create_from_onnx_params(
                        onnx_pads=onnx_pads,
                        onnx_mode=node.attributes.get('mode', 'constant'),
                        constant_value=constant_value,
                    ),
                    onnx_mapping=onnx_mapping_from_node(node=node),
                )

            return OperationConverterResult(
                torch_module=OnnxPadDynamic(mode=_onnx_to_torch_mode(node.attributes.get('mode', 'constant'))),
                onnx_mapping=onnx_mapping_from_node(node=node),
            )

        for version in (13, 18):
            converter_registry._CONVERTER_REGISTRY[
                converter_registry.OperationDescription(domain='', operation_type='Pad', version=version)
            ] = _convert_pad

        def _convert_split(node, graph):
            return OperationConverterResult(
                torch_module=OnnxSplit13(axis=node.attributes.get('axis', 0), num_splits=len(node.output_values)),
                onnx_mapping=onnx_mapping_from_node(node=node),
            )

        for version in (13, 18):
            converter_registry._CONVERTER_REGISTRY[
                converter_registry.OperationDescription(domain='', operation_type='Split', version=version)
            ] = _convert_split

        class StaticGather(torch.nn.Module):
            def __init__(self, axis, indices_array):
                super().__init__()
                self._axis = axis
                if indices_array.ndim == 0:
                    self._indices = int(indices_array)
                else:
                    self._indices = None
                    self.register_buffer(
                        '_indices_tensor',
                        torch.from_numpy(np.ascontiguousarray(indices_array)).long(),
                    )

            def forward(self, input_tensor, *_ignored):
                axis = input_tensor.dim() + self._axis if self._axis < 0 else self._axis
                skip_axis = [slice(None)] * axis
                skip_axis.append(self._indices if self._indices is not None else self._indices_tensor)

                return input_tensor[tuple(skip_axis)]

        def _convert_gather(node, graph):
            axis = node.attributes.get('axis', 0)
            indices_name = node.input_values[1]
            if indices_name in graph.initializers:
                return OperationConverterResult(
                    torch_module=StaticGather(axis=axis, indices_array=graph.initializers[indices_name].to_numpy()),
                    onnx_mapping=onnx_mapping_from_node(node=node),
                )

            return OperationConverterResult(torch_module=OnnxGather(axis=axis), onnx_mapping=onnx_mapping_from_node(node=node))

        for version in (1, 11, 13):
            converter_registry._CONVERTER_REGISTRY[
                converter_registry.OperationDescription(domain='', operation_type='Gather', version=version)
            ] = _convert_gather

        class StaticReduceMean(torch.nn.Module):
            def __init__(self, axes, keepdims):
                super().__init__()
                self.inner = OnnxReduceStaticAxes(operation_type='ReduceMean', axes=axes, keepdims=keepdims)

            def forward(self, input_tensor, *_ignored):
                return self.inner(input_tensor)

        def _convert_reduce_mean(node, graph):
            axes = None
            if len(node.input_values) > 1:
                axes_name = node.input_values[1]
                if axes_name and axes_name in graph.initializers:
                    axes = graph.initializers[axes_name].to_numpy().flatten().tolist()
            elif 'axes' in node.attributes:
                axes = list(node.attributes['axes'])
            return OperationConverterResult(
                torch_module=StaticReduceMean(axes=axes, keepdims=node.attributes.get('keepdims', 1)),
                onnx_mapping=onnx_mapping_from_node(node=node),
            )

        for version in (13, 18):
            converter_registry._CONVERTER_REGISTRY[
                converter_registry.OperationDescription(domain='', operation_type='ReduceMean', version=version)
            ] = _convert_reduce_mean

        model = convert(onnx.load(str(flat_path)))
        model.eval()

        return model

    def export_pte(self, model, pte_path):
        from executorch.backends.xnnpack.partition.xnnpack_partitioner import XnnpackPartitioner
        from executorch.exir import to_edge_transform_and_lower

        torch._dynamo.config.cache_size_limit = 256
        audio_example = torch.randn(1, self.PROGRAM_SAMPLES)
        state_example = torch.zeros(2, 1, self.HIDDEN_SIZE)
        exported = torch.export.export(model, (audio_example, state_example))
        self.log('torch.export OK')
        edge = to_edge_transform_and_lower(exported, partitioner=[XnnpackPartitioner()])
        self.log('XNNPACK lowering OK')
        program = edge.to_executorch()
        pte_path.parent.mkdir(parents=True, exist_ok=True)
        pte_path.write_bytes(program.buffer)
        self.log(f'PTE saved: {pte_path.name} ({pte_path.stat().st_size} bytes)')

        return pte_path

    def validate(self, source_path, flat_path, pte_path):
        from executorch.runtime import Runtime

        method = Runtime.get().load_program(str(pte_path)).load_method('forward')
        original = ort.InferenceSession(str(source_path), providers=['CPUExecutionProvider'])
        flat = ort.InferenceSession(str(flat_path), providers=['CPUExecutionProvider'])
        rng = np.random.default_rng(self.SEED)
        noise = []
        for step in range(self.PARITY_SAMPLES):
            audio = rng.standard_normal((1, self.PROGRAM_SAMPLES)).astype(np.float32)
            state = rng.standard_normal((2, 1, self.HIDDEN_SIZE)).astype(np.float32)
            reference = original.run(
                None,
                {'input': audio, 'state': state, 'sr': np.array(self.SAMPLE_RATE_HZ, dtype=np.int64)},
            )
            folded = flat.run(None, {'input': audio, 'state': state})
            candidate = method.execute([torch.from_numpy(audio), torch.from_numpy(state)])
            et_prob = candidate[0].numpy()
            et_state = candidate[1].numpy()
            fold_diff = max(
                float(np.max(np.abs(reference[0] - folded[0]))),
                float(np.max(np.abs(reference[1] - folded[1]))),
            )
            for_name = max(
                float(np.max(np.abs(folded[0] - et_prob))),
                float(np.max(np.abs(folded[1] - et_state))),
            )
            relative_max = for_name / max(
                1.0,
                float(np.max(np.abs(folded[0]))),
                float(np.max(np.abs(folded[1]))),
            )
            noise.append({'foldMaxAbs': fold_diff, 'etRelativeMax': relative_max})
            if fold_diff != 0.0:
                raise SystemExit(f'sr fold is not bit exact: {fold_diff}')
            if relative_max > self.PARITY_RELATIVE_MAX:
                raise SystemExit(f'ET diverges from ORT on noise chunk: {relative_max:.2e}')
        self.log(f'noise parity OK: max relative diff {max(item["etRelativeMax"] for item in noise):.2e}')

        speech = self.load_speech_samples()
        voiced_ratio, speech_summary = self.run_speech_smoke(method, speech)
        if voiced_ratio < 0.8:
            raise SystemExit(f'speech not detected by the PTE: voiced ratio {voiced_ratio:.2f}')
        silence_probability = self.run_silence_smoke(method)
        if silence_probability >= 0.5:
            raise SystemExit(f'silence reads as voiced: {silence_probability:.4f}')
        self.log(f'speech smoke OK ({speech_summary}) | silence prob {silence_probability:.4f}')

        return {
            'noiseMaxRelativeDiff': round(max(item['etRelativeMax'] for item in noise), 10),
            'speechVoicedRatio': round(voiced_ratio, 3),
            'speechMeanProbability': round(speech_summary['mean'], 3),
            'silenceProbability': round(silence_probability, 4),
        }

    def run_speech_smoke(self, method, samples):
        state = np.zeros((2, 1, self.HIDDEN_SIZE), dtype=np.float32)
        context = np.zeros((1, self.CONTEXT_SAMPLES), dtype=np.float32)
        chunk_count = len(samples) // self.WINDOW_SAMPLES
        probabilities = []
        for index in range(chunk_count):
            chunk = samples[index * self.WINDOW_SAMPLES:(index + 1) * self.WINDOW_SAMPLES]
            program_input = np.concatenate([context, chunk.reshape(1, -1)], axis=1)
            candidate = method.execute(
                [torch.from_numpy(program_input.astype(np.float32)), torch.from_numpy(state)]
            )
            probabilities.append(float(candidate[0].numpy().reshape(-1)[0]))
            state = candidate[1].numpy()
            context = chunk[-self.CONTEXT_SAMPLES:].reshape(1, self.CONTEXT_SAMPLES)
        voiced_ratio = sum(probability > 0.7 for probability in probabilities) / len(probabilities)
        summary = {'mean': float(np.mean(probabilities)), 'max': float(max(probabilities)), 'chunks': len(probabilities)}

        return voiced_ratio, summary

    def run_silence_smoke(self, method):
        state = np.zeros((2, 1, self.HIDDEN_SIZE), dtype=np.float32)
        context = np.zeros((1, self.CONTEXT_SAMPLES), dtype=np.float32)
        silence = np.zeros((1, self.WINDOW_SAMPLES), dtype=np.float32)
        probability = 0.0
        for _ in range(8):
            program_input = np.concatenate([context, silence], axis=1)
            candidate = method.execute([torch.from_numpy(program_input), torch.from_numpy(state)])
            probability = float(candidate[0].numpy().reshape(-1)[0])
            state = candidate[1].numpy()
            context = silence[:, -self.CONTEXT_SAMPLES:].copy()

        return probability

    def load_speech_samples(self):
        from scipy.io import wavfile
        from scipy.signal import resample_poly

        joined = []
        for name in ('speech_thomas_16k.wav', 'speech_amelie_16k.wav'):
            path = self.FIXTURES_DIR / name
            if not path.exists():
                raise SystemExit(f'speech fixture missing: {path}')
            rate, samples = wavfile.read(str(path))
            if samples.dtype.kind in ('i', 'u'):
                info = np.iinfo(samples.dtype)
                samples = samples.astype(np.float32) / max(abs(info.min), info.max)
            else:
                samples = samples.astype(np.float32)
            if samples.ndim == 2:
                samples = samples.mean(axis=1)
            if rate != self.SAMPLE_RATE_HZ:
                divisor = int(np.gcd(rate, self.SAMPLE_RATE_HZ))
                samples = resample_poly(samples, self.SAMPLE_RATE_HZ // divisor, rate // divisor)
            joined.append(np.asarray(samples, dtype=np.float32))

        return np.concatenate(joined)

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
        parser.add_argument('--source', default=str(self.DEFAULT_SOURCE))
        parser.add_argument('--flat-output', default=str(self.DEFAULT_FLAT))
        parser.add_argument('--pte-output', default=str(self.DEFAULT_PTE))
        parser.add_argument('--verify-source-sha', default='')
        args = parser.parse_args()

        started = time.perf_counter()
        torch.manual_seed(self.SEED)
        np.random.seed(self.SEED)
        source_path = Path(args.source)
        flat_path = Path(args.flat_output)
        pte_path = Path(args.pte_output)
        flat_path, source_sha = self.fold_sample_rate(source_path, flat_path, args.verify_source_sha)
        model = self.build_torch_model(flat_path)
        self.log(f'onnx2torch OK, params: {sum(parameter.numel() for parameter in model.parameters())}')
        self.export_pte(model, pte_path)
        validation = self.validate(source_path, flat_path, pte_path)
        checksum_path = self.write_checksums(pte_path, self.FIXTURES_DIR / 'config.yaml')
        report = {
            'source': {'file': source_path.name, 'sha256': source_sha},
            'flatOnnx': {'file': flat_path.name, 'bytes': flat_path.stat().st_size},
            'pte': {
                'file': pte_path.name,
                'bytes': pte_path.stat().st_size,
                'sha256': hashlib.sha256(pte_path.read_bytes()).hexdigest(),
            },
            'validation': validation,
            'checksumFile': checksum_path.name,
            'exportSeconds': round(time.perf_counter() - started, 2),
        }
        self.log(f'export report: {json.dumps(report)}')


if __name__ == '__main__':
    SileroVadExporter().run()
