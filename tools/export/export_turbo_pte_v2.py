#!/usr/bin/env python3
"""
Export Whisper large-v3-turbo to ExecuTorch .pte (XNNPACK), v2 stateful contract.

State lives INSIDE the program as shared mutable buffers
(MemoryPlanningPass(share_mutable_buffers=True) — the ExecuTorch LLM pattern,
proven by probe_mutable_buffers.py and probe_mutable_lower.py: the buffer is
allocated once on the shared arena (mem_id=2, same offset per FQN) across ALL
methods, and writes done by one method are read by another). Per token, the JS
side sends token/position and the two derived masks (~1.8 KB) instead of ~80 MB.

One program `turbo_state_xnnpack_fp32.pte` with methods:
  forward()                                  -> f32[1]   (ExecuTorch keeps a forward; unused)
  fill_cross_kv(encodings f32[1,S,D])        -> ()       (NO return — see below)
      cross-attention K/V computed ONCE per window (never per token); the
      result lives in the shared kv_cross buffer. Returning the buffer cost
      ~196 MB of memcpy per window: react-native-executorch copies EVERY
      method output into a JS-side placeholder, and nothing ever reads kv_cross
      from JS. decode_step still returns its logits (the loop needs them).
  decode_step(token i64[1,1], position i64[1,1], write_mask f32[T], active_mask f32[T])
                                             -> logits f32[1,1,VOCAB]
      reads kv_cross + k_cache/v_cache buffers, writes the updated caches back
      into the buffers; returns logits only.

Mask convention (masks are INPUTS built by the TS loop from `position`):
  write_mask[t]  = 1.0 on the slot written this step (t == position)
  active_mask[t] = 1.0 on the slots attended (t <= position)
so no mask-construction ops (arange/eq/gt/not) stay on the hot path, and stale
cache slots above the current position are never read (no reset method needed).

Metrics: max absolute / relative difference against the HF eager model
(cosine can exceed 1.0 by numeric error and is deliberately not used).
"""

import argparse
import copy
import json
import os
import sys
from collections import Counter

import torch
from transformers import WhisperForConditionalGeneration

MODEL_DIR = 'fixtures-local/models/whisper-large-v3-turbo'
SAMPLE_RATE = 16_000
N_MELS = 128
N_FFT = 400
HOP = 160
N_FRAMES = 3_000  # 30 s of audio
MAX_NEW_TOKENS = 224  # generated tokens (requirement: >= 224)
MAX_PROMPT_LENGTH = 4  # SOT + language + task + notimestamps
CACHE_LENGTH = MAX_NEW_TOKENS + MAX_PROMPT_LENGTH  # attention cache slots total
SHARED_ARENA_ID = 2  # ExecuTorch shared mutable-buffer arena (see the probes)

INFRA_PREFIXES = ('<built-in function getitem>', '<function alloc', '<function view')

# encode(): ONLY the log-mel front-end may stay portable (XNNPACK has no FFT),
# plus the int64 seek-index arithmetic, layer norms and token gather (all NOT
# delegated by XNNPACK 1.4.1) and lowering copies. ANY network compute op
# (bmm/softmax/gelu/add.Tensor/sigmoid...) or boolean mask op outside this list
# fails the export — v1 let them through, this is the tightened gate.
ENCODE_PORTABLE_PREFIXES = (
    # log-mel front-end
    'aten::_fft_r2c', 'aten::abs', 'aten::pow', 'aten::mm', 'aten::log10',
    'aten::maximum', 'aten::max', 'aten::mean', 'aten::var', 'aten::sqrt', 'aten::sub',
    'aten::full_like',
    # int64 index arithmetic for the dynamic mel gather (seek) — not network compute
    'aten::add',
    # structural non-delegables: token gather + layer norm
    'aten::native_layer_norm', 'aten::embedding',
    # positional-embedding arange (embed_positions) — gather plumbing, not compute
    'aten::arange',
    # lowering / dim-order plumbing (copies)
    'aten::expand_copy', 'aten::unsqueeze_copy', 'aten::select_copy',
    'aten::permute_copy', 'aten::squeeze_copy', 'aten::view_as_real_copy',
    'aten::index', 'aten::unfold_copy',
)

# state program: decode_step/fill_cross_kv are pure network compute — XNNPACK
# delegates it all (proven: v1 cross_kv kept ONE op). Remaining portables are
# memory plumbing, buffer slot selects, layer norms and the token gather only,
# plus copy_ — the ONE op that mutates each shared buffer (3 total per run:
# kv_cross fill + the two cache writes; not a compute op).
STATE_PORTABLE_PREFIXES = (
    'aten::expand_copy', 'aten::select_copy', 'aten::copy_',
    'aten::native_layer_norm', 'aten::embedding', 'aten::index',
    'dim_order_ops._to_dim_order_copy',
)

# decode_step_policy adds the token-choice policy on top of the same decoder
# body: scalar comparisons + boolean mask algebra, argmax and logsumexp on the
# 51,866-wide score vector — ALL CPU (XNNPACK has none of these), in-graph, a
# fixed ~15-op count. The per-method check below keeps the decoder methods on
# the strict STATE list so a stray boolean op cannot sneak back into them.
POLICY_PORTABLE_PREFIXES = STATE_PORTABLE_PREFIXES + (
    'aten::where', 'aten::eq', 'aten::ne', 'aten::lt', 'aten::ge', 'aten::gt',
    'aten::bitwise_and', 'aten::bitwise_or', 'aten::bitwise_not',
    'aten::add', 'aten::argmax', 'aten::logsumexp', 'aten::max', 'aten::amax',
    'aten::sum', 'aten::exp', 'aten::log',
    'aten::select', 'aten::gather', 'aten::scalar_tensor',
    'aten::squeeze_copy', 'aten::view_copy',
)


def log(message: str) -> None:
    print(f'[export-turbo-v2] {message}', flush=True)


def use_eager_encoder_attention(model: WhisperForConditionalGeneration) -> None:
    """Route ONLY the encoder attention through eager_attention_forward.

    The torch sdpa MATH decomposition emits a per-layer NaN guard
    (eq(scores, -inf) -> logical_not -> any.dim -> where) even when
    attention_mask=None, and that guard stays OUTSIDE every XNNPACK delegate
    (256 portable ops on the encoder hot path). The Whisper encoder carries no
    mask (HF passes attention_mask=None), so eager_attention_forward — the
    same matmul/softmax/matmul — is bit-equivalent and fully delegated. The
    decoder keeps sdpa: its exported path is the hand-written decode_step math
    (already guard-free). Only the encoder modules get a config copy; the
    attention interface is re-read from self.config at every forward."""
    encoder_config = copy.copy(model.config)
    encoder_config._attn_implementation = 'eager'
    for layer in model.model.encoder.layers:
        layer.self_attn.config = encoder_config


def center_pad_30s(waveform: torch.Tensor) -> torch.Tensor:
    """HF pads the waveform to 30 s centred on the signal (same as whisper_decode.center_pad,
    local copy to avoid a circular import)."""
    total = SAMPLE_RATE * 30
    if waveform.shape[0] >= total:
        return waveform[:total].clone()
    padding_total = total - waveform.shape[0]
    left = padding_total // 2
    right = padding_total - left
    return torch.nn.functional.pad(waveform, (left, right))


def qc8_prepare_and_convert(graph, calibration_inputs):
    """PT2E static qc8 via XNNPACKQuantizer — the ONLY quantization path this
    backend executes correctly (probe_quant_runtime: the torchao dequant-inline
    path passes the graph check but runs wrong at runtime; qc8 runs right).
    Quantizes nn.Linear ONLY: XNNPACK has no quantized embedding kernel, and
    the mel convs stay fp32 (tiny)."""
    from executorch.backends.xnnpack.quantizer.xnnpack_quantizer import (
        XNNPACKQuantizer,
        get_symmetric_quantization_config,
    )
    from torchao.quantization.pt2e.quantize_pt2e import convert_pt2e, prepare_pt2e

    quantizer = XNNPACKQuantizer()
    quantizer.filter_fn = lambda node: node.op == 'call_module' \
        and isinstance(graph_modules_lookup(graph, node), torch.nn.Linear)
    quantizer.set_global(get_symmetric_quantization_config(is_dynamic=False))
    prepared = prepare_pt2e(graph, quantizer)
    with torch.no_grad():
        for inputs in calibration_inputs:
            prepared(*inputs)
    return convert_pt2e(prepared)


def graph_modules_lookup(graph, node):
    modules = dict(graph.named_modules())
    return modules[node.target]


def qc8_encoder_calibration(waveform, seek_zero):
    """Real podcast windows — noise calibration would clip the activation ranges."""
    import numpy as np
    from scipy.io.wavfile import read as read_wav

    inputs = [(waveform, seek_zero)]
    for index in (6, 8):
        path = f'fixtures-local/podcast_windows/source/window_{index:02d}.wav'
        sample_rate, audio = read_wav(path)
        assert sample_rate == SAMPLE_RATE, f'{path}: unexpected sample rate'
        inputs.append((center_pad_30s(torch.from_numpy(audio.astype(np.float32))), torch.tensor([0], dtype=torch.int64)))
    return inputs


def qc8_state_calibration_tokens(nb_steps=12):
    """Teacher-forced real token ids: the human reference text of window_02."""
    from pathlib import Path
    from transformers import AutoTokenizer

    reference = Path('fixtures-local/podcast_reference/window_02.txt').read_text(encoding='utf-8').strip()
    tokenizer = AutoTokenizer.from_pretrained(MODEL_DIR)
    ids = tokenizer(reference, add_special_tokens=False).input_ids
    assert len(ids) >= nb_steps, f'reference text too short: {len(ids)} ids'
    return ids[:nb_steps]


class Int8TokenEmbedding(torch.nn.Module):
    """Int8 weight-only drop-in for decoder.embed_tokens: per-row symmetric
    int8 weight, dequantized inline. torchao does not quantize nn.Embedding.
    Cuts the per-token memory read 4x (266 MB fp32 -> 66 MB int8)."""

    def __init__(self, embedding: torch.nn.Embedding) -> None:
        super().__init__()
        weight = embedding.weight.detach().to(torch.float32)
        scale = weight.abs().amax(dim=1, keepdim=True).clamp(min=1e-8) / 127.0
        self.register_buffer('weight_int8', torch.round(weight / scale).clamp(-127, 127).to(torch.int8))
        self.register_buffer('scale', scale.reshape(-1))

    def forward(self, input_ids: torch.Tensor) -> torch.Tensor:
        weight = self.weight_int8.to(torch.float32) * self.scale.unsqueeze(1)
        return torch.nn.functional.embedding(input_ids, weight)


class Int8PositionalEmbedding(torch.nn.Module):
    """Int8 weight-only drop-in for decoder.embed_positions, replicating the
    two branches of WhisperPositionalEmbedding.forward (slice by
    past_key_values_length, or index by position_ids)."""

    def __init__(self, embedding: torch.nn.Embedding) -> None:
        super().__init__()
        weight = embedding.weight.detach().to(torch.float32)
        scale = weight.abs().amax(dim=1, keepdim=True).clamp(min=1e-8) / 127.0
        self.register_buffer('weight_int8', torch.round(weight / scale).clamp(-127, 127).to(torch.int8))
        self.register_buffer('scale', scale.reshape(-1))

    def forward(self, input_ids: torch.Tensor, past_key_values_length: int = 0, position_ids: torch.Tensor | None = None) -> torch.Tensor:
        weight = self.weight_int8.to(torch.float32) * self.scale.unsqueeze(1)
        if position_ids is None:
            return weight[past_key_values_length : past_key_values_length + input_ids.shape[1]]
        return weight[position_ids]


def qc8_export_encode_program(model: WhisperForConditionalGeneration, mel_filters: torch.Tensor, output_path: str) -> 'EncoderWrapper':
    """qc8 static quant of the encoder program (all encoder Linears incl.
    proj through the PT2E flow), calibrated on real podcast windows."""
    from executorch.backends.xnnpack.partition.xnnpack_partitioner import XnnpackPartitioner
    from executorch.exir import to_edge_transform_and_lower

    wrapper = EncoderWrapper(model, mel_filters)
    waveform = torch.randn(SAMPLE_RATE * 30) * 0.1
    seek_zero = torch.tensor([0], dtype=torch.int64)
    exported = torch.export.export(wrapper, (waveform, seek_zero), strict=True)
    converted = qc8_prepare_and_convert(exported.module(), qc8_encoder_calibration(waveform, seek_zero))
    final = torch.export.export(converted, (waveform, seek_zero), strict=True)
    edge = to_edge_transform_and_lower(final, partitioner=[XnnpackPartitioner()])
    program = edge.to_executorch()
    with open(output_path, 'wb') as handle:
        handle.write(program.buffer)
    check_portable_ops(edge, ENCODE_PORTABLE_PREFIXES, 'encode-int8')
    log(f'encode-int8: exported {output_path} ({len(program.buffer) / 1e6:.1f} MB)')
    return wrapper


def qc8_export_state_programs(model: WhisperForConditionalGeneration, mel_filters: torch.Tensor, output_path: str) -> 'TurboDecoderState':
    """qc8 static quant of the state program, one traced graph per method.

    fill_cross_kv and decode_step share NO Linear (the cross k/v projections
    are only used by fill_cross_kv; decode_step reads the kv_cross buffer),
    so quantizing each method separately duplicates no weight. Calibration:
    real podcast encodings for fill, real encodings + teacher-forced reference
    tokens for decode_step."""
    from executorch.backends.xnnpack.partition.xnnpack_partitioner import XnnpackPartitioner
    from executorch.exir import ExecutorchBackendConfig, to_edge_transform_and_lower
    from executorch.exir.capture._capture import patch_forward
    from executorch.exir.passes import MemoryPlanningPass
    from scipy.io.wavfile import read as read_wav

    import numpy as np

    config = model.config
    nb_layers = config.decoder_layers
    nb_heads = config.decoder_attention_heads
    head_dim = config.d_model // nb_heads
    source_len = config.max_source_positions
    cache_shape = (nb_layers, 1, nb_heads, CACHE_LENGTH, head_dim)
    kv_shape = (nb_layers, 2, 1, nb_heads, source_len, head_dim)
    state = TurboDecoderState(model, kv_shape, cache_shape)

    token = torch.tensor([[model.generation_config.decoder_start_token_id or 50258]], dtype=torch.int64)
    position_0 = torch.tensor([[0]], dtype=torch.int64)
    write_0, active_0 = build_step_masks(0)

    # real encodings for calibration (3 windows)
    calibration_encodings = []
    wrapper = EncoderWrapper(model, mel_filters)
    for index in (2, 6, 8):
        path = f'fixtures-local/podcast_windows/source/window_{index:02d}.wav'
        sample_rate, audio = read_wav(path)
        assert sample_rate == SAMPLE_RATE, f'{path}: unexpected sample rate'
        window_waveform = center_pad_30s(torch.from_numpy(audio.astype(np.float32)))
        with torch.no_grad():
            calibration_encodings.append(wrapper(window_waveform, torch.tensor([0], dtype=torch.int64)).detach())

    programs = {}
    converted_methods = {}

    # --- fill_cross_kv
    with patch_forward(state, state.fill_cross_kv):
        exported = torch.export.export(state, (calibration_encodings[0],), strict=True)
    converted_fill = qc8_prepare_and_convert(exported.module(), [(encodings,) for encodings in calibration_encodings])
    converted_methods['fill_cross_kv'] = converted_fill
    with torch.no_grad():
        converted_fill(calibration_encodings[0])
    expected_kv = converted_fill.kv_cross.clone()  # buffer mutated in place, no return anymore
    programs['fill_cross_kv'] = torch.export.export(converted_fill, (calibration_encodings[0],), strict=True)

    # --- decode_step: calibrate on real encodings + teacher-forced tokens
    token_ids = qc8_state_calibration_tokens(nb_steps=16)
    calibration_inputs = []
    for step_index, token_id in enumerate(token_ids):
        position = step_index % (CACHE_LENGTH - 4)
        write_mask, active_mask = build_step_masks(position)
        step_token = torch.tensor([[token_id]], dtype=torch.int64)
        step_position = torch.tensor([[position]], dtype=torch.int64)
        calibration_inputs.append((step_token, step_position, write_mask, active_mask))

    with patch_forward(state, state.decode_step):
        exported = torch.export.export(state, (token, position_0, write_0, active_0), strict=True)

    from executorch.backends.xnnpack.quantizer.xnnpack_quantizer import (
        XNNPACKQuantizer,
        get_symmetric_quantization_config,
    )
    from torchao.quantization.pt2e.quantize_pt2e import convert_pt2e, prepare_pt2e

    quantizer = XNNPACKQuantizer()
    quantizer.filter_fn = lambda node: node.op == 'call_module' \
        and isinstance(dict(exported.module().named_modules()).get(node.target), torch.nn.Linear)
    quantizer.set_global(get_symmetric_quantization_config(is_dynamic=False))
    prepared = prepare_pt2e(exported.module(), quantizer)
    with torch.no_grad():
        for encodings in calibration_encodings:
            state.fill_cross_kv(encodings)  # fill the ORIGINAL buffers (shared with the traced graph)
            if hasattr(prepared, 'kv_cross'):
                prepared.kv_cross.copy_(state.kv_cross)
                prepared.k_cache.zero_()
                prepared.v_cache.zero_()
            for inputs in calibration_inputs:
                prepared(*inputs)
    converted_step = convert_pt2e(prepared)
    converted_methods['decode_step'] = converted_step
    with torch.no_grad():
        if hasattr(converted_step, 'kv_cross'):
            converted_step.kv_cross.copy_(expected_kv)
            converted_step.k_cache.zero_()
            converted_step.v_cache.zero_()
        expected_logits = converted_step(token, position_0, write_0, active_0).clone()
    programs['decode_step'] = torch.export.export(converted_step, (token, position_0, write_0, active_0), strict=True)

    edge = to_edge_transform_and_lower(programs, partitioner=[XnnpackPartitioner()])
    program = edge.to_executorch(ExecutorchBackendConfig(
        memory_planning_pass=MemoryPlanningPass(share_mutable_buffers=True),
        emit_mutable_buffer_names=True,
    ))
    with open(output_path, 'wb') as handle:
        handle.write(program.buffer)

    buffer_offsets = []
    for plan in program.executorch_program.execution_plan:
        offsets = {}
        for value in plan.values:
            allocation = getattr(value.val, 'allocation_info', None)
            if allocation is not None and allocation.memory_id == SHARED_ARENA_ID:
                fqn = value.val.extra_tensor_info.fully_qualified_name
                offsets[fqn] = (allocation.memory_id, allocation.memory_offset_low)
        buffer_offsets.append(offsets)
    shared_locations: dict[str, tuple[int, int]] = {}
    for method_index, offsets in enumerate(buffer_offsets):
        for fqn, location in offsets.items():
            previous = shared_locations.get(fqn)
            assert previous is None or previous == location, (
                f'state-int8: buffer {fqn} at {location} in plan {method_index}, was {previous} elsewhere'
            )
            shared_locations[fqn] = location
    expected_buffers = {'kv_cross', 'k_cache', 'v_cache'}
    missing = expected_buffers - set(shared_locations)
    assert not missing, f'state-int8: buffers missing from the shared arena: {missing}'
    log(f'state-int8: shared arena (mem_id={SHARED_ARENA_ID}) locations: {shared_locations}')

    check_portable_ops(edge, STATE_PORTABLE_PREFIXES, 'state-int8')
    log(f'state-int8: exported {output_path} ({len(program.buffer) / 1e6:.1f} MB)')

    qc8_validate_runtime_int8(output_path, calibration_encodings[0], expected_kv, expected_logits,
                              token, position_0, write_0, active_0)
    return state


def log_weight_storage(module: torch.nn.Module) -> str:
    """Byte report of parameters+buffers by dtype: the pre-export proof that
    weights really live in int8/int4, complementing the .pte file size."""
    from collections import defaultdict

    by_dtype = defaultdict(lambda: [0, 0])
    for _, tensor in list(module.named_parameters()) + list(module.named_buffers()):
        entry = by_dtype[str(tensor.dtype)]
        entry[0] += 1
        entry[1] += tensor.numel() * tensor.element_size()
    return ', '.join(
        f'{key}: {entry[0]} tensors / {entry[1] / 1e6:.0f} MB'
        for key, entry in sorted(by_dtype.items())
    )


def export_xnnpack_quantized_programs(
    model: WhisperForConditionalGeneration,
    mel_filters: torch.Tensor,
    variant: str,
    encode_path: str,
    state_path: str,
    programs_to_export: frozenset[str] = frozenset({'encode', 'state'}),
) -> None:
    """XNNPACK recipe parity of Parakeet's export (pt_export_int8_v2.py), on
    the v2 turbo contract.

    variant '8da8w': PT2E dynamic int8 activations + per-channel int8 weights
    (recipe PT2E_INT8_DYNAMIC_PER_CHANNEL), no calibration needed.
    variant '8da4w': torchao Int8DynamicActivationIntxWeight(int4, PerAxis(0))
    (recipe TORCHAO_INT8_DYNAMIC_ACT_INT4_WEIGHT_PER_CHANNEL) — the intx layout
    exports to affine torchao ops that the partitioner preserves and delegates
    (unlike Int4WeightOnlyConfig, which needs mslk).

    Variants '8da8w-v2' / '8da4w-v2' follow the react-native-executorch whisper
    recipe (executorch-export-recipes, exporter_models/whisper/xnnpack): quantize_
    the source module with Int8DynamicActivationIntxWeightConfig BEFORE export and
    WITHOUT unwrap_tensor_subclass, keep aten.linear whole via
    _core_aten_ops_exception_list + AddmmToLinearTransform (the default matmul
    decomposition loses the affine the partitioner needs to link its quantized
    path), default partitioner. 8da8w-pc is the catalog config; 8da4w uses
    PerGroup(32) as validated by cosine against eager fp32."""
    from executorch.backends.xnnpack.partition.xnnpack_partitioner import XnnpackPartitioner
    from executorch.exir import EdgeCompileConfig, ExecutorchBackendConfig, to_edge_transform_and_lower
    from executorch.exir.capture._capture import patch_forward
    from executorch.exir.passes import MemoryPlanningPass

    recipe_v2 = variant in ('8da8w-v2', '8da4w-v2')
    dynamic_quant = variant == '8da8w'
    assert variant in ('8da8w', '8da4w', '8da8w-v2', '8da4w-v2'), f'unknown variant {variant}'

    compile_config = EdgeCompileConfig(_check_ir_validity=False)
    transform_passes = None
    partitioner = XnnpackPartitioner()
    if recipe_v2:
        from executorch.backends.transforms.addmm_mm_to_linear import AddmmToLinearTransform

        compile_config = EdgeCompileConfig(
            _check_ir_validity=False,
            _core_aten_ops_exception_list=[torch.ops.aten.linear.default],
        )
        transform_passes = [AddmmToLinearTransform()]

    def quantize_module_v2(module, scheme):
        from torchao.quantization import MappingType, quantize_
        from torchao.quantization.granularity import PerAxis, PerGroup
        from torchao.quantization.quant_api import Int8DynamicActivationIntxWeightConfig

        weight_dtype = torch.int4 if scheme.startswith('8da4w') else torch.int8
        if scheme.endswith('-pc'):
            weight_granularity = PerAxis(axis=0)
        elif '-g' in scheme:
            weight_granularity = PerGroup(int(scheme.rsplit('-g', 1)[1]))
        else:
            raise AssertionError(f'unsupported scheme {scheme}')
        quantize_(module, Int8DynamicActivationIntxWeightConfig(
            weight_dtype=weight_dtype,
            weight_granularity=weight_granularity,
            weight_mapping_type=MappingType.SYMMETRIC,
        ))

    def assert_quantized_weights(module, label):
        quantized = [name for name, parameter in module.named_parameters()
                     if type(parameter) is not torch.Tensor]
        assert quantized, f'{label}: quantize_ was a no-op (every parameter is a plain fp32 Tensor)'
        log(f'{label}: {len(quantized)} quantized weight tensors | {log_weight_storage(module)}')

    def quantize_graph(graph, sample_inputs):
        if dynamic_quant:
            from executorch.backends.xnnpack.quantizer.xnnpack_quantizer import (
                XNNPACKQuantizer,
                get_symmetric_quantization_config,
            )
            from torchao.quantization.pt2e.quantize_pt2e import convert_pt2e, prepare_pt2e

            quantizer = XNNPACKQuantizer()
            quantizer.filter_fn = lambda node: node.op == 'call_module' \
                and isinstance(graph_modules_lookup(graph, node), torch.nn.Linear)
            quantizer.set_global(get_symmetric_quantization_config(is_per_channel=True, is_dynamic=True))
            prepared = prepare_pt2e(graph, quantizer)
            # weight observers need one forward pass to compute per-channel scales
            # (activations are dynamic and carry no observer state)
            with torch.no_grad():
                prepared(*sample_inputs)
            converted = convert_pt2e(prepared)
            partitioner = XnnpackPartitioner(precision_type=ConfigPrecisionType.DYNAMIC_QUANT)
            return converted, partitioner

        raise AssertionError('int4 path quantizes the source module (quantize_module_int4), not the exported graph')

    def quantize_module_int4(module):
        """torchao AQT on the SOURCE module: after torch.export the nn.Linear are
        call_function nodes and quantize_ silently becomes a no-op."""
        from torchao.quantization import Int8DynamicActivationIntxWeightConfig, PerAxis, quantize_
        from torchao.utils import unwrap_tensor_subclass

        quantize_(module, Int8DynamicActivationIntxWeightConfig(
            weight_dtype=torch.int4, weight_granularity=PerAxis(axis=0),
        ))
        unwrap_tensor_subclass(module)

    def assert_affine_present(exported_program, label):
        affine = [node for node in exported_program.graph.nodes
                  if node.target == torch.ops.torchao.quantize_affine.default]
        assert affine, f'{label}: quantize_ was a no-op (no torchao quantize_affine in the graph)'

    # --- shared geometry + step inputs (needed by both programs and the fp32 refs)
    config = model.config
    nb_layers = config.decoder_layers
    nb_heads = config.decoder_attention_heads
    head_dim = config.d_model // nb_heads
    cache_shape = (nb_layers, 1, nb_heads, CACHE_LENGTH, head_dim)
    kv_shape = (nb_layers, 2, 1, nb_heads, config.max_source_positions, head_dim)
    token = torch.tensor([[model.generation_config.decoder_start_token_id or 50258]], dtype=torch.int64)
    position_0 = torch.tensor([[0]], dtype=torch.int64)
    write_0, active_0 = build_step_masks(0)
    encodings_probe = torch.zeros(1, config.max_source_positions, config.d_model)

    fp32_expected_kv = None
    fp32_expected_logits = None

    if recipe_v2:
        # fp32 EAGER references captured BEFORE quantization mutates the model:
        # the int4 gate is cosine against fp32 — an eager-quantized comparison
        # would pass even with a broken unpack (both sides unpacking alike)
        with torch.no_grad():
            fp32_state = TurboDecoderState(model, kv_shape, cache_shape)
            fp32_state.fill_cross_kv(encodings_probe)
            fp32_expected_kv = fp32_state.kv_cross.clone()
            fp32_expected_logits = fp32_state.decode_step(token, position_0, write_0, active_0).clone()
            del fp32_state

    # quantify the whole model ONCE (encoder + decoder + lm_head): EncoderWrapper
    # and TurboDecoderState share the same nn.Linear objects, quantizing both
    # subtrees separately would re-quantize already-intx weights (aten.view crash).
    # Needed even when only the state is re-exported: both programs read these weights.
    if recipe_v2:
        quantize_module_v2(model, '8da8w-pc' if variant == '8da8w-v2' else '8da4w-g32')
        assert_quantized_weights(model, variant)
    elif not dynamic_quant:
        quantize_module_int4(model)

    if 'encode' in programs_to_export:
        wrapper = EncoderWrapper(model, mel_filters)
        wrapper.requires_grad_(False)
        waveform = torch.randn(SAMPLE_RATE * 30) * 0.1
        seek_zero = torch.tensor([0], dtype=torch.int64)
        exported = torch.export.export(wrapper, (waveform, seek_zero), strict=not recipe_v2)
        if dynamic_quant:
            converted, partitioner = quantize_graph(exported.module(), (waveform, seek_zero))
            final = torch.export.export(converted, (waveform, seek_zero), strict=True)
        else:
            final, partitioner = exported, partitioner
            if not recipe_v2:
                assert_affine_present(exported, 'encode-int4')
        edge = to_edge_transform_and_lower(final, partitioner=[partitioner], compile_config=compile_config,
                                           transform_passes=transform_passes)
        program = edge.to_executorch()
        with open(encode_path, 'wb') as handle:
            handle.write(program.buffer)
        check_portable_ops(edge, ENCODE_PORTABLE_PREFIXES, f'encode-{variant}')
        log(f'encode-{variant}: exported {encode_path} ({len(program.buffer) / 1e6:.1f} MB)')

    if 'state' not in programs_to_export:
        return

    # --- state program (per-method quantize + joint lowering for shared buffers)
    state = TurboDecoderState(model, kv_shape, cache_shape)
    # strict=False traces the ORIGINAL module (no clone-detach like strict=True);
    # quantized parameters still carry requires_grad=True and to_executorch's
    # in-place buffer copies then fail on leaf variables
    state.requires_grad_(False)

    programs = {}
    expected_kv = None
    expected_logits = None
    expected_token = None
    expected_logprob = None
    grammar_0 = torch.tensor([0, 0, -1, 0, 1], dtype=torch.int64)  # last token is text, timestamps mode
    for method_name, sample_args in (
        ('fill_cross_kv', (torch.zeros(1, config.max_source_positions, config.d_model),)),
        ('decode_step', (token, position_0, write_0, active_0)),
        ('decode_step_policy', (token, position_0, write_0, active_0, grammar_0)),
    ):
        with patch_forward(state, getattr(state, method_name)):
            exported = torch.export.export(state, sample_args, strict=not recipe_v2)
        if dynamic_quant:
            converted, method_partitioner = quantize_graph(exported.module(), sample_args)
            final = torch.export.export(converted, sample_args, strict=True)
        else:
            converted, final = exported.module(), exported
            if not recipe_v2:
                assert_affine_present(exported, f'state-int4/{method_name}')
        programs[method_name] = final
        with torch.no_grad():
            if method_name == 'fill_cross_kv':
                converted(*sample_args)
                expected_kv = converted.kv_cross.clone()
            else:
                if hasattr(converted, 'kv_cross'):
                    converted.kv_cross.copy_(expected_kv)
                    converted.k_cache.zero_()
                    converted.v_cache.zero_()
                outputs = converted(*sample_args)
                if method_name == 'decode_step_policy':
                    expected_token = outputs[0].clone()
                    expected_logprob = outputs[1].clone()
                else:
                    expected_logits = outputs.clone()

    edge = to_edge_transform_and_lower(programs, partitioner=[partitioner], compile_config=compile_config,
                                       transform_passes=transform_passes)
    program = edge.to_executorch(ExecutorchBackendConfig(
        memory_planning_pass=MemoryPlanningPass(share_mutable_buffers=True),
        emit_mutable_buffer_names=True,
    ))
    with open(state_path, 'wb') as handle:
        handle.write(program.buffer)
    method_prefixes = {
        'forward': STATE_PORTABLE_PREFIXES,
        'fill_cross_kv': STATE_PORTABLE_PREFIXES,
        'decode_step': STATE_PORTABLE_PREFIXES,
        'decode_step_policy': POLICY_PORTABLE_PREFIXES,
    }
    check_portable_ops(edge, method_prefixes, f'state-{variant}')
    log(f'state-{variant}: exported {state_path} ({len(program.buffer) / 1e6:.1f} MB)')
    log(f'state-{variant}: {log_weight_storage(state)}')

    if dynamic_quant:
        tolerance = 1e-2
    else:
        # dynamic int8/weights: the XNNPACK qc8 kernel accumulates differently
        # from eager dequant-inline (fill_cross_kv stays bit-identical, decode
        # diverges on the largest logits only) — WER is the real gate
        tolerance = 0.5
    qc8_validate_runtime_int8(state_path, encodings_probe,
                             expected_kv, expected_logits, token, position_0, write_0, active_0,
                             max_logit_abs=tolerance)
    validate_runtime_policy(state_path, encodings_probe, token, position_0, write_0, active_0)

    if recipe_v2:
        validate_runtime_vs_eager_fp32(state_path, encodings_probe,
                                       fp32_expected_kv, fp32_expected_logits,
                                       token, position_0, write_0, active_0)


def validate_runtime_vs_eager_fp32(output_path: str, encodings: torch.Tensor, expected_kv: torch.Tensor,
                                   expected_logits: torch.Tensor, token: torch.Tensor, position_0: torch.Tensor,
                                   write_0: torch.Tensor, active_0: torch.Tensor) -> None:
    """int4 gate: runtime output must match the EAGER FP32 model (cosine > 0.999,
    max abs < 0.5). The runtime-vs-eager-quantized gate above cannot detect a
    broken unpack (both sides unpack alike) — the PerAxis int4 failure proved it."""
    from executorch.runtime import Runtime

    runtime = Runtime.get()
    loaded = runtime.load_program(output_path)
    fill = loaded.load_method('fill_cross_kv')
    step = loaded.load_method('decode_step')
    # fill_cross_kv returns nothing since the no-copy contract: the kv_cross
    # buffer is no longer observable from the runtime. The chained signal
    # (fill then step against the same encodings) carries it: the eager
    # expected_logits were produced with the SAME buffer content.
    fill.execute([encodings])
    logits = step.execute([token, position_0, write_0, active_0])[0]
    absolute, relative = diff_stats(logits, expected_logits)
    cosine = float(torch.nn.functional.cosine_similarity(logits.flatten(), expected_logits.flatten(), dim=0))
    log(f'runtime fill+decode_step vs eager fp32: max abs = {absolute:.2e}, max rel = {relative:.2e}, cosine = {cosine:.6f}')
    assert cosine > 0.999 and absolute < 0.5, f'runtime vs fp32 mismatch: abs={absolute}, rel={relative}, cosine={cosine}'


def qc8_validate_runtime_int8(output_path, encodings, expected_kv, expected_logits, token, position_0, write_0, active_0, max_logit_abs=1e-2) -> None:
    """Runtime parity of the quantized .pte against the EAGER QUANTIZED graph
    (the quantization error is expected; what must hold is runtime == eager).
    int4 weights keep a looser max_logit_abs: 16 quantization levels plus
    per-tensor int8 activations make two correct implementations of the same
    quantized dot product disagree by ~0.1-0.2 per logit."""
    from executorch.runtime import Runtime

    runtime = Runtime.get()
    loaded = runtime.load_program(output_path)
    log(f'runtime methods: {sorted(loaded.method_names)}')
    fill = loaded.load_method('fill_cross_kv')
    step = loaded.load_method('decode_step')
    # no kv return anymore: validate the chained fill -> step against the eager
    # quantized reference, which consumed the same kv content (expected_kv was
    # read off the buffer before export). Absolute is the signal: relative is
    # meaningless on near-zero kv cells and on logits crossing zero.
    fill.execute([encodings])
    logits = step.execute([token, position_0, write_0, active_0])[0]
    absolute, relative = diff_stats(logits, expected_logits)
    cosine = float(torch.nn.functional.cosine_similarity(logits.flatten(), expected_logits.flatten(), dim=0))
    log(f'runtime fill+decode_step quantized vs eager quantized: max abs = {absolute:.2e}, max rel = {relative:.2e}, cosine = {cosine:.6f}')
    assert absolute < max_logit_abs and cosine > 0.999, f'runtime logits mismatch: abs={absolute}, rel={relative}, cosine={cosine}'


def load_model() -> WhisperForConditionalGeneration:
    model = WhisperForConditionalGeneration.from_pretrained(MODEL_DIR, torch_dtype=torch.float32)
    model.eval()
    use_eager_encoder_attention(model)
    config = model.config
    log(
        f'model loaded: d_model={config.d_model} enc_layers={config.encoder_layers} '
        f'dec_layers={config.decoder_layers} heads={config.decoder_attention_heads} '
        f'mels={config.num_mel_bins} vocab={config.vocab_size}'
    )
    return model


def build_mel_filters(model: WhisperForConditionalGeneration) -> torch.Tensor:
    from transformers import AutoFeatureExtractor

    # transformers 5.x stores mel_filters as [freq_bins, mel_bins] — transpose to [mel, freq]
    extractor = AutoFeatureExtractor.from_pretrained(MODEL_DIR)
    filters = torch.tensor(extractor.mel_filters, dtype=torch.float32).t().contiguous()
    assert filters.shape == (N_MELS, N_FFT // 2 + 1), f'unexpected mel filters shape {filters.shape}'
    return filters


def log_mel_128(waveform: torch.Tensor, mel_filters: torch.Tensor) -> torch.Tensor:
    """Exact HF WhisperFeatureExtractor math (transformers 5.22), in-graph, ONE 30 s window.

    Note: HF does NOT normalize the waveform in this pipeline (do_normalize stays None)."""
    stft = torch.stft(
        waveform, N_FFT, HOP, window=torch.hann_window(N_FFT, dtype=waveform.dtype), return_complex=True
    )
    # ExecuTorch verifier forbids aten.abs with complex64 input / float32 output —
    # compute |X|² from real/imag pairs instead (equivalent to abs()**2).
    stft_pairs = torch.view_as_real(stft)
    magnitudes = stft_pairs[..., 0] ** 2 + stft_pairs[..., 1] ** 2
    magnitudes = magnitudes[..., :-1]  # HF drops the last frame (stft[..., :-1])
    mel_spec = mel_filters @ magnitudes
    # maximum with a constant (NOT clamp): the edge passes decompose clamp into
    # eq/where/full_like/any/logical_not boolean ops — maximum stays delegated
    log_spec = torch.log10(torch.maximum(mel_spec, torch.full_like(mel_spec, 1e-10)))
    log_spec = torch.maximum(log_spec, log_spec.max() - 8.0)
    result = (log_spec + 4.0) / 4.0
    assert result.shape == (N_MELS, N_FRAMES), f'unexpected log-mel shape {result.shape}'
    return result


def validate_mel(model: WhisperForConditionalGeneration, mel_filters: torch.Tensor) -> None:
    import numpy as np
    from transformers import AutoFeatureExtractor

    extractor = AutoFeatureExtractor.from_pretrained(MODEL_DIR)
    rng = np.random.default_rng(42)
    waveform = rng.normal(0, 0.1, SAMPLE_RATE * 30).astype(np.float32)
    hf_features = extractor(waveform, sampling_rate=SAMPLE_RATE, return_tensors='pt').input_features  # [1,128,3000]
    ours = log_mel_128(torch.from_numpy(waveform), mel_filters).unsqueeze(0)
    difference = (hf_features - ours).abs()
    relative = difference / hf_features.abs().clamp(min=1e-6)
    log(f'mel validation vs HF feature extractor: max abs = {difference.max().item():.2e}, '
        f'max rel = {relative.max().item():.2e}')
    assert difference.max().item() < 1e-3, f'mel mismatch too large: {difference.max().item()}'


def diff_stats(ours: torch.Tensor, reference: torch.Tensor) -> tuple[float, float]:
    difference = (ours - reference).abs()
    absolute = difference.max().item()
    relative = (difference / reference.abs().clamp(min=1e-6)).max().item()
    return absolute, relative


class EncoderWrapper(torch.nn.Module):
    """waveform f32[T] + seek_frames i64[1] -> encodings f32[1,S,d_model];
    log-mel 128 in-graph.

    The timestamps mode re-segments the window (HF advances the seek and
    re-encodes the remaining audio). To see EXACTLY the mel slice HF encodes
    (real frames + zero pad), the full-window mel is computed in-graph and the
    chunk is gathered dynamically: frames [seek : seek + 3000], zero beyond
    the audio."""

    def __init__(self, model: WhisperForConditionalGeneration, mel_filters: torch.Tensor) -> None:
        super().__init__()
        self.encoder = model.model.encoder
        self.mel_filters = mel_filters
        self.chunk_positions = torch.arange(N_FRAMES, dtype=torch.int64)
        self.zero_pad = torch.zeros(N_MELS, N_FRAMES)  # in-graph constant (get_attr)

    def forward(self, waveform: torch.Tensor, seek_frames: torch.Tensor) -> torch.Tensor:
        mel = log_mel_128(waveform, self.mel_filters)  # [128, 3000]
        padded = torch.cat([mel, self.zero_pad], dim=1)  # [128, 6000]
        positions = self.chunk_positions + seek_frames[0]
        chunk = padded[:, positions]  # [128, 3000], zero-padded beyond the audio
        return self.encoder(chunk.unsqueeze(0)).last_hidden_state


class PolicyHead(torch.nn.Module):
    """Token choice IN the graph (option C, docs/execution-stack-whisper.md §5).

    EXACT rule order validated in (a′) against whisper_decode.apply_logit_processors:
      1. grammar: mark forbidden ids from the decode state (5 int64 scalars:
         last_is_ts, penult_is_ts, last_ts_id or -1, first_step, timestamps_mode);
         the ids are applied to the scores as ONE fused [V] mask right before
         the argmax (they still weigh in the raw-score mass gate, rule 2)
      2. mass gate on RAW scores AFTER grammar, BEFORE suppressions — a
         suppressed text id still weighs in and can flip the gate, the
         no-timestamps marker never does; with a segment open the text side is
         [eos_id, ts_begin): EOS stays competitive, otherwise the timestamps win
      3. suppressions (never chosen)
      4. argmax — tie broken by the LOWEST id (torch.argmax takes the first max)
      5. exact confidence: ln p of the chosen token over the ids allowed after
         every mask (logsumexp of the masked scores — no candidate approximation)

    Loop guards and motif cutting stay in TS: they read the generated sequence,
    not the scores."""

    def __init__(self, vocab_size: int, suppress_ids, begin_suppress_ids, eos_id: int,
                 no_timestamps_id: int, timestamp_begin_id: int, max_initial_timestamp_index: int) -> None:
        super().__init__()
        self.register_buffer('arange', torch.arange(vocab_size, dtype=torch.int64))
        suppress_mask = torch.zeros(vocab_size, dtype=torch.bool)
        suppress_mask[list(suppress_ids)] = True
        self.register_buffer('suppress_mask', suppress_mask)
        begin_suppress_mask = torch.zeros(vocab_size, dtype=torch.bool)
        begin_suppress_mask[list(begin_suppress_ids)] = True
        self.register_buffer('begin_suppress_mask', begin_suppress_mask)
        # per-case constant text masks (scalar cascade picks one per step): the
        # marker <|notimestamps|> is excluded from every timestamps-mode one
        self.register_buffer('text_std_mask', self.arange < no_timestamps_id)
        self.register_buffer('text_eos_mask', (self.arange >= eos_id) & (self.arange < no_timestamps_id))
        self.register_buffer('text_full_mask', torch.ones(vocab_size, dtype=torch.bool))
        self.register_buffer('text_none_mask', torch.zeros(vocab_size, dtype=torch.bool))
        self.register_buffer('first_ts_mask',
                             (self.arange >= timestamp_begin_id)
                             & (self.arange < timestamp_begin_id + max_initial_timestamp_index + 1))
        self.register_buffer('ts_none_mask', torch.zeros(vocab_size, dtype=torch.bool))
        # scalar constants as tensors: torch.export keeps them as in-graph get_attr
        self.eos_id = torch.tensor(eos_id, dtype=torch.int64)
        self.no_timestamps_id = torch.tensor(no_timestamps_id, dtype=torch.int64)
        self.timestamp_begin_id = torch.tensor(timestamp_begin_id, dtype=torch.int64)
        self.max_initial_timestamp_index = torch.tensor(max_initial_timestamp_index, dtype=torch.int64)
        self.neg_inf = torch.tensor(float('-inf'))
        self.i64_zero = torch.tensor(0, dtype=torch.int64)
        self.i64_one = torch.tensor(1, dtype=torch.int64)
        # export-time contract (docs/execution-stack-whisper.md §5): a mask covering
        # the whole vocabulary (or the whole text side) would make the in-graph
        # argmax return an arbitrary -inf id where the TS loop raises AsrException;
        # the timestamp region must stay suppression-free like the TS layout
        assert int(suppress_mask[:no_timestamps_id].sum()) < no_timestamps_id, (
            'suppress mask covers the whole text side: the in-graph argmax would be undefined'
        )
        assert not suppress_mask[timestamp_begin_id:].any(), (
            'suppress mask reaches the timestamp region: the TS layout keeps it suppression-free'
        )

    def apply(self, logits: torch.Tensor, grammar_state: torch.Tensor) -> tuple[torch.Tensor, torch.Tensor]:
        scores = logits.view(-1)  # [V]
        idx = self.arange
        mode_ts = grammar_state[4] != 0
        first = grammar_state[3] != 0
        last_is_ts = grammar_state[0] != 0
        penult_is_ts = grammar_state[1] != 0
        last_ts_id = grammar_state[2]

        # 1. grammar: every allowed range is CONTIGUOUS, so the two allowed
        # masks come from constant per-case text masks + one scalar bound for
        # the timestamps (no [V]-wide boolean algebra). Scalar ops only here.
        open_segment = mode_ts & last_is_ts & ~penult_is_ts
        closed_segment = mode_ts & last_is_ts & penult_is_ts
        text_allowed = torch.where(
            mode_ts,
            torch.where(first, self.text_none_mask,
                        torch.where(open_segment, self.text_eos_mask, self.text_std_mask)),
            self.text_full_mask,
        )
        # time never goes back: from the latest timestamp (an open segment may
        # repeat it), or from begin when none was produced yet
        ts_from = torch.where(
            last_ts_id < 0,
            self.timestamp_begin_id,
            last_ts_id + torch.where(open_segment, self.i64_zero, self.i64_one),
        )
        ts_allowed = torch.where(
            mode_ts,
            torch.where(
                first,
                self.first_ts_mask,
                # closed segment (two timestamps in a row): text MUST follow, no
                # timestamp is allowed at all — HF forbids the whole ts region
                torch.where(closed_segment, self.ts_none_mask, idx >= ts_from),
            ),
            self.ts_none_mask,
        )

        # 2. mass gate on raw scores BEFORE the suppressions (rule order a′): a
        # suppressed text id weighs in and can flip the gate; the marker never
        # does (the constant text masks already exclude it)
        lse_ts = torch.logsumexp(torch.where(ts_allowed, scores, self.neg_inf), dim=0)
        text_max = torch.max(torch.where(text_allowed, scores, self.neg_inf))
        gate = lse_ts > text_max
        gate_closes_text = gate & mode_ts
        scores = torch.where(gate_closes_text & text_allowed, self.neg_inf, scores)

        # 3. suppressions (never chosen; begin-side ones on the first step only)
        scores = torch.where(self.suppress_mask, self.neg_inf, scores)
        scores = torch.where(first & self.begin_suppress_mask, self.neg_inf, scores)

        # 3'. grammar-forbidden ids never enter the argmax nor the confidence
        # partition: one fused [V] mask — the allowed set is the UNION of the two
        # contiguous ranges built in step 1 (text XOR timestamps, disjoint),
        # applied AFTER the mass gate read the raw scores
        scores = torch.where(text_allowed | ts_allowed, scores, self.neg_inf)

        # 4. token: argmax, tie = lowest id
        token = torch.argmax(scores, dim=0).view(1)

        # 5. exact confidence over the ids allowed after every mask. gather, not
        # scores[token]: indexing by a VALUE (the argmax output) is data-dependent
        # and the tracer cannot guard a dynamic select (GuardOnDataDependentSymNode)
        lse_allowed = torch.logsumexp(scores, dim=0)
        logprob = torch.gather(scores, 0, token) - lse_allowed
        return token, logprob


class TurboDecoderState(torch.nn.Module):
    """Decoder state kept INSIDE the program: one module, three methods.

    Shared mutable buffers kv_cross/k_cache/v_cache (same tensor objects across
    methods — the memory planner merges them by FQN onto the shared arena)."""

    def __init__(self, model: WhisperForConditionalGeneration, kv_shape: torch.Size, cache_shape: torch.Size) -> None:
        super().__init__()
        self.decoder = model.model.decoder
        self.layers = self.decoder.layers
        self.proj_out = model.proj_out
        self.register_buffer('kv_cross', torch.zeros(kv_shape))
        self.register_buffer('k_cache', torch.zeros(cache_shape))
        self.register_buffer('v_cache', torch.zeros(cache_shape))
        # python attribute: captured as an in-graph constant (like mel_filters)
        self.attention_bias = torch.tensor(-1e9)
        generation_config = model.generation_config
        self.policy_head = PolicyHead(
            vocab_size=model.config.vocab_size,
            suppress_ids=generation_config.suppress_tokens or [],
            begin_suppress_ids=generation_config.begin_suppress_tokens or [],
            eos_id=generation_config.eos_token_id,
            no_timestamps_id=generation_config.no_timestamps_token_id,
            timestamp_begin_id=generation_config.no_timestamps_token_id + 1,
            max_initial_timestamp_index=generation_config.max_initial_timestamp_index,
        )

    def forward(self) -> torch.Tensor:
        # ExecuTorch multi-method programs keep a 'forward'; the real contract
        # is fill_cross_kv + decode_step below. Returning a constant attribute
        # keeps this method op-free (a get_attr, not a call_function).
        return self.attention_bias

    def fill_cross_kv(self, encodings: torch.Tensor) -> None:
        nb_heads = self.layers[0].encoder_attn.num_heads
        head_dim = self.layers[0].encoder_attn.head_dim
        keys = []
        values = []
        for layer in self.layers:
            attention = layer.encoder_attn
            key = attention.k_proj(encodings).view(1, -1, nb_heads, head_dim).transpose(1, 2)  # [1,H,S,D]
            value = attention.v_proj(encodings).view(1, -1, nb_heads, head_dim).transpose(1, 2)
            keys.append(key)
            values.append(value)
        stacked = torch.stack([torch.stack(keys, dim=0), torch.stack(values, dim=0)], dim=1)  # [L,2,1,H,S,D]
        self.kv_cross.copy_(stacked)
        # no return: the buffer is program state, RNE would memcpy it to JS

    def decode_step(
        self,
        token: torch.Tensor,  # i64 [1,1]
        position: torch.Tensor,  # i64 [1,1]
        write_mask: torch.Tensor,  # f32 [T] — 1.0 on the written slot
        active_mask: torch.Tensor,  # f32 [T] — 1.0 on the attended slots
    ) -> torch.Tensor:
        return self.decode_to_logits(token, position, write_mask, active_mask)

    def decode_step_policy(
        self,
        token: torch.Tensor,  # i64 [1,1]
        position: torch.Tensor,  # i64 [1,1]
        write_mask: torch.Tensor,  # f32 [T] — 1.0 on the written slot
        active_mask: torch.Tensor,  # f32 [T] — 1.0 on the attended slots
        grammar_state: torch.Tensor,  # i64 [5] (last_is_ts, penult_is_ts, last_ts_id or -1, first_step, timestamps_mode)
    ) -> tuple[torch.Tensor, torch.Tensor]:
        logits = self.decode_to_logits(token, position, write_mask, active_mask)
        return self.policy_head.apply(logits, grammar_state)

    def decode_to_logits(
        self,
        token: torch.Tensor,
        position: torch.Tensor,
        write_mask: torch.Tensor,
        active_mask: torch.Tensor,
    ) -> torch.Tensor:
        hidden = self.decoder.embed_tokens(token)  # [1,1,d_model]
        # WhisperPositionalEmbedding.forward(input_ids, past_key_values_length=0,
        # position_ids=None) slices weight[0:seq_len] when position_ids is None —
        # pass the position explicitly or EVERY step reads position 0's embedding.
        position_embedding = self.decoder.embed_positions(position, position_ids=position)  # [1,1,d_model]
        hidden = hidden + position_embedding

        nb_layers = len(self.layers)
        head_dim = self.layers[0].self_attn.head_dim
        nb_heads = self.layers[0].self_attn.num_heads
        cache_len = self.k_cache.shape[3]
        write_slot = write_mask.view(1, 1, cache_len, 1)
        # 1.0 on active slots -> bias 0 there; future slots -> -1e9 (same
        # convention as v1: only slots at or before `position` are attended).
        active_bias = (1.0 - active_mask).view(1, 1, 1, cache_len) * self.attention_bias

        k_cache_new = []
        v_cache_new = []
        for layer_index in range(nb_layers):
            layer = self.layers[layer_index]
            residual = hidden

            self_attention = layer.self_attn
            self_normed = layer.self_attn_layer_norm(hidden)  # pre-LN
            # HF scales q_proj output BEFORE the matmul (scaling=1.0 in the attention call).
            query = (self_attention.q_proj(self_normed) * self_attention.scaling).view(1, 1, nb_heads, head_dim).transpose(1, 2)  # [1,H,1,D]
            key = self_attention.k_proj(self_normed).view(1, 1, nb_heads, head_dim).transpose(1, 2)  # [1,H,1,D]
            value = self_attention.v_proj(self_normed).view(1, 1, nb_heads, head_dim).transpose(1, 2)

            cache_k = self.k_cache[layer_index]  # [1,H,T,D]
            cache_v = self.v_cache[layer_index]
            cache_k = cache_k * (1.0 - write_slot) + key * write_slot
            cache_v = cache_v * (1.0 - write_slot) + value * write_slot

            scores = torch.matmul(query, cache_k.transpose(-1, -2)) + active_bias  # [1,H,1,T]
            weights = torch.softmax(scores, dim=-1)
            hidden_self = torch.matmul(weights, cache_v).transpose(1, 2).reshape(1, 1, -1)  # [1,1,d_model]
            hidden = residual + self_attention.out_proj(hidden_self)

            residual = hidden
            cross_attention = layer.encoder_attn
            cross_normed = layer.encoder_attn_layer_norm(hidden)  # pre-LN
            layer_kv = self.kv_cross[layer_index]  # [2,1,H,S,D]
            cross_key = layer_kv[0]  # [1,H,S,D]
            cross_value = layer_kv[1]
            query_cross = (cross_attention.q_proj(cross_normed) * cross_attention.scaling).view(1, 1, nb_heads, head_dim).transpose(1, 2)
            scores_cross = torch.matmul(query_cross, cross_key.transpose(-1, -2))
            weights_cross = torch.softmax(scores_cross, dim=-1)
            hidden_cross = torch.matmul(weights_cross, cross_value).transpose(1, 2).reshape(1, 1, -1)
            hidden = residual + cross_attention.out_proj(hidden_cross)

            residual = hidden
            ffn_normed = layer.final_layer_norm(hidden)  # pre-LN
            hidden = residual + layer.fc2(layer.activation_fn(layer.fc1(ffn_normed)))

            k_cache_new.append(cache_k)
            v_cache_new.append(cache_v)

        hidden = self.decoder.layer_norm(hidden)
        logits = self.proj_out(hidden)  # [1,1,vocab]
        self.k_cache.copy_(torch.stack(k_cache_new, dim=0))  # [L,1,H,T,D]
        self.v_cache.copy_(torch.stack(v_cache_new, dim=0))
        return logits


def check_portable_ops(edge, allowed_prefixes, label: str) -> dict[str, dict[str, int]]:
    """Count non-delegated ops per method; FAIL LOUD on anything off-whitelist.

    `allowed_prefixes` is either a tuple applied to EVERY method, or a
    {method_name: tuple} map — decode_step_policy needs the wider POLICY list
    while decode_step/fill_cross_kv stay on the strict STATE list."""
    counters: dict[str, dict[str, int]] = {}
    for method_name in edge.methods:
        prefixes = (allowed_prefixes.get(method_name) if isinstance(allowed_prefixes, dict)
                    else allowed_prefixes)
        assert prefixes is not None, f'{label}/{method_name}: no whitelist for this method'
        graph = edge.exported_program(method_name).graph
        nodes = list(graph.nodes)
        non_delegated = [
            str(node.target).replace('aten.', 'aten::')
            for node in nodes
            if node.op == 'call_function' and 'delegate' not in str(node.target).lower()
        ]
        unexpected = sorted({
            op
            for op in non_delegated
            if not any(op.startswith(allowed_prefix) for allowed_prefix in prefixes)
            and not any(op.startswith(infra) for infra in INFRA_PREFIXES)
        })
        assert not unexpected, f'{label}/{method_name}: non-whitelisted portable ops: {unexpected[:12]}'
        counter: Counter[str] = Counter()
        counter.update(non_delegated)
        counters[method_name] = dict(counter.most_common())
        log(f'{label}/{method_name}: {len(non_delegated)} portable ops: {counters[method_name]}')
    return counters


def export_encode_program(wrapper: torch.nn.Module, example_args: tuple, output_path: str, label: str) -> None:
    from executorch.backends.xnnpack.partition.xnnpack_partitioner import XnnpackPartitioner
    from executorch.exir import to_edge_transform_and_lower

    exported = torch.export.export(wrapper, example_args)
    edge = to_edge_transform_and_lower(exported, partitioner=[XnnpackPartitioner()])
    program = edge.to_executorch()
    with open(output_path, 'wb') as handle:
        handle.write(program.buffer)
    check_portable_ops(edge, ENCODE_PORTABLE_PREFIXES, label)
    log(f'{label}: exported {output_path} ({len(program.buffer) / 1e6:.1f} MB), tightened no-fallback check passed')


def export_state_program(module: TurboDecoderState, methods: dict, output_path: str, label: str) -> None:
    """Multi-method export with shared mutable buffers (probe-proven pattern):
    export each named method via patch_forward, lower with XNNPACK, then plan
    with share_mutable_buffers so every method sees the SAME buffer memory."""
    from executorch.backends.xnnpack.partition.xnnpack_partitioner import XnnpackPartitioner
    from executorch.exir import ExecutorchBackendConfig, to_edge_transform_and_lower
    from executorch.exir.capture._capture import patch_forward
    from executorch.exir.passes import MemoryPlanningPass

    programs = {'forward': torch.export.export(module, (), strict=True)}
    for method_name, sample_args in methods.items():
        with patch_forward(module, getattr(module, method_name)):
            programs[method_name] = torch.export.export(module, sample_args, strict=True)
    edge = to_edge_transform_and_lower(programs, partitioner=[XnnpackPartitioner()])
    program = edge.to_executorch(ExecutorchBackendConfig(
        memory_planning_pass=MemoryPlanningPass(share_mutable_buffers=True),
        emit_mutable_buffer_names=True,
    ))
    with open(output_path, 'wb') as handle:
        handle.write(program.buffer)

    # shared-arena proof: every buffer FQN present in several plans must map to
    # the SAME (arena, offset) — otherwise the methods would each own a private
    # copy. A plan that never touches a buffer legitimately omits it.
    buffer_offsets = []
    for plan in program.executorch_program.execution_plan:
        offsets = {}
        for value in plan.values:
            allocation = getattr(value.val, 'allocation_info', None)
            if allocation is not None and allocation.memory_id == SHARED_ARENA_ID:
                fqn = value.val.extra_tensor_info.fully_qualified_name
                offsets[fqn] = (allocation.memory_id, allocation.memory_offset_low)
        buffer_offsets.append(offsets)
    shared_locations: dict[str, tuple[int, int]] = {}
    for method_index, offsets in enumerate(buffer_offsets):
        for fqn, location in offsets.items():
            previous = shared_locations.get(fqn)
            assert previous is None or previous == location, (
                f'{label}: buffer {fqn} at {location} in plan {method_index}, was {previous} elsewhere'
            )
            shared_locations[fqn] = location
    expected_buffers = {'kv_cross', 'k_cache', 'v_cache'}
    missing = expected_buffers - set(shared_locations)
    assert not missing, f'{label}: buffers missing from the shared arena: {missing}'
    log(f'{label}: shared arena (mem_id={SHARED_ARENA_ID}) locations: {shared_locations}')

    method_prefixes = {
        'forward': STATE_PORTABLE_PREFIXES,
        'fill_cross_kv': STATE_PORTABLE_PREFIXES,
        'decode_step': STATE_PORTABLE_PREFIXES,
        'decode_step_policy': POLICY_PORTABLE_PREFIXES,
    }
    check_portable_ops(edge, method_prefixes, label)
    log(f'{label}: exported {output_path} ({len(program.buffer) / 1e6:.1f} MB), tightened no-fallback check passed')


def build_step_masks(position: int) -> tuple[torch.Tensor, torch.Tensor]:
    write_mask = torch.zeros(CACHE_LENGTH)
    write_mask[position] = 1.0
    active_mask = torch.zeros(CACHE_LENGTH)
    active_mask[:position + 1] = 1.0
    return write_mask, active_mask


def validate_two_steps(state_module: TurboDecoderState, model: WhisperForConditionalGeneration,
                       encodings: torch.Tensor, token_0: torch.Tensor, token_1: torch.Tensor) -> dict:
    """Parity of the stateful contract across TWO steps, eager module vs HF
    (DynamicCache). Both module calls hit the same buffers, so step 1 proves
    the cache write/read path as well as the math."""
    position_0 = torch.tensor([[0]], dtype=torch.int64)
    position_1 = torch.tensor([[1]], dtype=torch.int64)
    write_0, active_0 = build_step_masks(0)
    write_1, active_1 = build_step_masks(1)
    with torch.no_grad():
        state_module.fill_cross_kv(encodings)
        ours_0 = state_module.decode_step(token_0, position_0, write_0, active_0)
        ours_1 = state_module.decode_step(token_1, position_1, write_1, active_1)
        step_0 = model.model.decoder(
            input_ids=token_0,
            encoder_hidden_states=encodings,
            past_key_values=None,
            use_cache=True,
        )
        reference_0 = model.proj_out(step_0.last_hidden_state)
        step_1 = model.model.decoder(
            input_ids=token_1,
            encoder_hidden_states=encodings,
            past_key_values=step_0.past_key_values,
            use_cache=True,
        )
        reference_1 = model.proj_out(step_1.last_hidden_state)
    absolute_0, relative_0 = diff_stats(ours_0, reference_0)
    absolute_1, relative_1 = diff_stats(ours_1, reference_1)
    log(f'eager stateful parity step 0 vs HF: max abs = {absolute_0:.2e}, max rel = {relative_0:.2e}')
    log(f'eager stateful parity step 1 vs HF (cache read-back): max abs = {absolute_1:.2e}, max rel = {relative_1:.2e}')
    assert absolute_0 < 1e-1 and relative_0 < 1e-1, f'step 0 mismatch: abs={absolute_0}, rel={relative_0}'
    assert absolute_1 < 1e-1 and relative_1 < 1e-1, f'step 1 mismatch: abs={absolute_1}, rel={relative_1}'
    return {'reference_0': reference_0, 'reference_1': reference_1,
            'position_0': position_0, 'position_1': position_1,
            'write_0': write_0, 'active_0': active_0, 'write_1': write_1, 'active_1': active_1}


def validate_runtime_two_steps(output_path: str, encodings: torch.Tensor, token_0: torch.Tensor,
                               token_1: torch.Tensor, references: dict) -> None:
    """Reload the .pte through the ExecuTorch runtime and replay the same two
    steps: cross-kv fill, then decode_step reading what the previous step wrote."""
    from executorch.runtime import Runtime

    runtime = Runtime.get()
    loaded = runtime.load_program(output_path)
    log(f'runtime methods: {sorted(loaded.method_names)}')
    fill = loaded.load_method('fill_cross_kv')
    step = loaded.load_method('decode_step')
    # fill_cross_kv returns nothing (no-copy contract): the buffer content is
    # proven by the chained steps below against the eager two-step references.
    fill.execute([encodings])
    logits_0 = step.execute([token_0, references['position_0'], references['write_0'], references['active_0']])[0]
    logits_1 = step.execute([token_1, references['position_1'], references['write_1'], references['active_1']])[0]
    absolute_0, relative_0 = diff_stats(logits_0, references['reference_0'])
    absolute_1, relative_1 = diff_stats(logits_1, references['reference_1'])
    log(f'runtime stateful parity step 0: max abs = {absolute_0:.2e}, max rel = {relative_0:.2e}')
    log(f'runtime stateful parity step 1 (shared buffer read-back): max abs = {absolute_1:.2e}, max rel = {relative_1:.2e}')
    assert absolute_0 < 1e-1 and relative_0 < 1e-1, f'runtime step 0 mismatch: abs={absolute_0}, rel={relative_0}'
    assert absolute_1 < 1e-1 and relative_1 < 1e-1, f'runtime step 1 mismatch: abs={absolute_1}, rel={relative_1}'


def validate_runtime_policy(state_path, encodings, token, position, write_mask, active_mask) -> None:
    """decode_step_policy runtime parity: the in-graph decision must match the
    reference processors (rule order a′) applied to the SAME runtime logits.
    Token STRICT; ln p within the quant runtime tolerance (same rationale as the
    logits one: XNNPACK qc8 accumulates differently from eager)."""
    import whisper_decode  # lazy: whisper_decode imports THIS module for its constants

    from executorch.runtime import Runtime

    runtime = Runtime.get()
    loaded = runtime.load_program(state_path)
    fill = loaded.load_method('fill_cross_kv')
    policy = loaded.load_method('decode_step_policy')
    step = loaded.load_method('decode_step')
    fill.execute([encodings])
    with open(os.path.join(MODEL_DIR, 'generation_config.json'), encoding='utf-8') as handle:
        suppress_ids = json.load(handle)['suppress_tokens']
    cases = (
        ([0, 0, -1, 0, 1], [100], False, 'timestamps', 'normal'),
        ([1, 0, 50390, 0, 1], [100, 50390], False, 'timestamps', 'open-segment'),
        ([0, 0, -1, 0, 0], [100], False, 'notimestamps', 'nts'),
    )
    for grammar_values, generated, first_step, mode, label in cases:
        state_tensor = torch.tensor(grammar_values, dtype=torch.int64)
        # decode_step and decode_step_policy rewrite the SAME cache slot with the
        # SAME values, so the runtime logits agree — read them once, apply the
        # reference processors, then compare the in-graph decision
        logits = step.execute([token, position, write_mask, active_mask])[0]
        processed = whisper_decode.apply_logit_processors(
            logits.view(-1).clone(), generated, first_step, mode, suppress_ids)
        oracle_token = int(torch.argmax(processed))
        oracle_logprob = float(processed[oracle_token] - torch.logsumexp(processed, dim=0))
        token_out, logprob_out = policy.execute(
            [token, position, write_mask, active_mask, state_tensor])
        token_out = int(token_out[0])
        logprob_out = float(logprob_out[0])
        assert token_out == oracle_token, (
            f'policy runtime parity ({label}): token {token_out} vs oracle {oracle_token}'
        )
        assert abs(logprob_out - oracle_logprob) < 0.05, (
            f'policy runtime parity ({label}): ln p {logprob_out} vs oracle {oracle_logprob}'
        )
        log(f'runtime policy parity ({label}): token={token_out} ln p={logprob_out:.6f} matches oracle')


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument('--stages', default='mel,encode,state', help='comma list: mel,encode,state')
    parser.add_argument('--programs', default='encode,state',
                        help='quantized variants only, comma list: which programs to write (encode,state)')
    parser.add_argument('--quantize', default='', choices=['', 'int8', '8da8w', '8da4w', '8da8w-v2', '8da4w-v2'],
                        help='variant: int8 = PT2E static qc8; 8da8w/8da4w = Parakeet recipe; '
                             '*-v2 = react-native-executorch whisper recipe')
    arguments = parser.parse_args()
    stages = {stage.strip() for stage in arguments.stages.split(',')}
    variant = arguments.quantize or 'fp32'
    encode_path = f'fixtures-local/turbo_encode_xnnpack_{variant}.pte'
    state_path = f'fixtures-local/turbo_state_xnnpack_{variant}.pte'

    torch.manual_seed(7)
    model = load_model()
    mel_filters = build_mel_filters(model)

    if 'mel' in stages:
        log('stage: mel validation vs HF feature extractor')
        validate_mel(model, mel_filters)

    if arguments.quantize == 'int8':
        log('stage: int8 qc8 (PT2E static quant, calibrated on real podcast data)')
        qc8_export_encode_program(model, mel_filters, encode_path)
        qc8_export_state_programs(model, mel_filters, state_path)
        log('done')
        return 0

    if arguments.quantize in ('8da8w', '8da4w', '8da8w-v2', '8da4w-v2'):
        log(f'stage: {arguments.quantize} (XNNPACK recipe, dynamic activations)')
        programs_to_export = frozenset(value.strip() for value in arguments.programs.split(','))
        export_xnnpack_quantized_programs(model, mel_filters, arguments.quantize, encode_path, state_path,
                                          programs_to_export=programs_to_export)
        log('done')
        return 0

    if 'encode' in stages:
        log('stage: encode (mel + encoder in-graph, tightened whitelist)')
        encoder = EncoderWrapper(model, mel_filters)
        waveform = torch.randn(SAMPLE_RATE * 30) * 0.1
        seek_zero = torch.tensor([0], dtype=torch.int64)
        reference_mel = log_mel_128(waveform, mel_filters).unsqueeze(0)
        with torch.no_grad():
            reference = model.model.encoder(reference_mel).last_hidden_state
            ours = encoder(waveform, seek_zero)
        absolute, relative = diff_stats(ours, reference)
        log(f'encode validation vs eager encoder: max abs = {absolute:.2e}, max rel = {relative:.2e}')
        assert absolute < 1e-2 and relative < 1e-2, f'encoder mismatch: abs={absolute}, rel={relative}'
        export_encode_program(encoder, (waveform, seek_zero), encode_path, f'encode-{variant}')

    if 'state' in stages:
        log('stage: stateful program (fill_cross_kv + decode_step, shared mutable buffers)')
        config = model.config
        d_model = config.d_model
        nb_layers = config.decoder_layers
        nb_heads = config.decoder_attention_heads
        head_dim = d_model // nb_heads
        source_len = config.max_source_positions  # 1500
        cache_shape = (nb_layers, 1, nb_heads, CACHE_LENGTH, head_dim)
        kv_shape = (nb_layers, 2, 1, nb_heads, source_len, head_dim)

        waveform = torch.randn(SAMPLE_RATE * 30) * 0.1
        seek_zero = torch.tensor([0], dtype=torch.int64)
        encodings = EncoderWrapper(model, mel_filters)(waveform, seek_zero).detach()
        assert tuple(encodings.shape)[1] == source_len, f'encodings span {tuple(encodings.shape)}'

        state_module = TurboDecoderState(model, kv_shape, cache_shape)
        token_0 = torch.tensor([[model.generation_config.decoder_start_token_id or 50258]], dtype=torch.int64)
        token_1 = torch.tensor([[token_0.item() + 1]], dtype=torch.int64)

        references = validate_two_steps(state_module, model, encodings, token_0, token_1)
        grammar_0 = torch.tensor([0, 0, -1, 0, 1], dtype=torch.int64)
        export_state_program(
            state_module,
            {
                'fill_cross_kv': (encodings,),
                'decode_step': (token_0, references['position_0'], references['write_0'], references['active_0']),
                'decode_step_policy': (token_0, references['position_0'], references['write_0'],
                                       references['active_0'], grammar_0),
            },
            state_path,
            f'state-{variant}',
        )
        validate_runtime_two_steps(
            state_path, encodings, token_0, token_1, references
        )
        validate_runtime_policy(
            state_path, encodings, token_0, references['position_0'], references['write_0'], references['active_0']
        )

    log('done')
    return 0


if __name__ == '__main__':
    sys.exit(main())
