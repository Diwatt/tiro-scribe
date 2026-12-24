#!/usr/bin/env python3
"""Mac parity harness for the exported parakeet-ultra int8 8da8w bundle.

Checks, against the reference fp32 model and the repo fixtures:
  1. every bundle file matches parakeet-ultra-artifacts.sha256;
  2. encoder int8 vs fp32 cosine >= 0.99 on legacy20 window_01 and window_05;
  3. WER on legacy20 (human reference, 20 windows, 2049 words) <= 15 %;
  4. WER on extract_w03 (human truth, windows rebuilt from the project VAD) — reported,
     guarded by --extract-max-wer.

The decoder step and the joint run fp32, the TDT greedy loop uses the retained
real_frames + 2 end margin. Mel and tokenizer come from the reference HF processor
(nvidia/parakeet-tdt-0.6b-v3); the bundle ships its own tokenizer.json.

Usage (heavy: run through pnpm heavy):
  pnpm heavy validate-parakeet-ultra 40 tools/.venv/bin/python \
    tools/bench/validate_parakeet_ultra_pte.py
"""

import argparse
import json
import math
import re
import sys
import time
from pathlib import Path

import numpy as np
import soundfile as sf
import torch
from transformers import AutoModelForTDT, AutoProcessor

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / 'tools' / 'bench'))
sys.path.insert(0, str(Path(__file__).resolve().parents[2] / 'tools' / 'export'))
sys.path.insert(0, str(Path(__file__).resolve().parents[2] / 'tools' / 'fixtures'))

from parakeet_bundle import ParakeetBundle  # noqa: E402
from text_normalization import TextNormalization  # noqa: E402
from word_error_rate import WordErrorRate  # noqa: E402


class ParakeetUltraValidator:
    ROOT = Path(__file__).resolve().parents[2]
    TDT_END_MARGIN = 2
    UNKNOWN = re.compile(r'\[[^\]]*\?\]')
    LEGACY20_DIR = ROOT / 'fixtures-local' / 'podcast_windows' / 'source'
    LEGACY20_REFERENCE_DIR = ROOT / 'fixtures-local' / 'podcast_reference'
    EXTRACT_SOURCE = ROOT / 'fixtures-local' / 'e2e_extract' / 'podcast_extract_w03.wav'
    EXTRACT_TRUTH = ROOT / 'e2e' / 'golden' / 'extract_w03.truth.json'
    VAD_ONNX = ROOT / 'fixtures-local' / 'vad' / 'silero_vad_16k_flat.onnx'

    @staticmethod
    def log(message):
        print(f'[validate-parakeet-ultra] {message}', flush=True)

    def tdt_loop(self, enc_seq, decoder_step, joint, max_frames, config):
        """Greedy TDT decode driving the exported .pte programs.

        Upstream references: executorch.examples.models.parakeet.export_parakeet_tdt
        (greedy_decode_executorch targets a single combined program, not our
        three-program bundle) and transformers' ParakeetTDTGenerationMixin,
        which can serve as an fp32 transcript oracle."""
        blank = config['blank_token_id']
        vocab_size = config['vocab_size']
        start_token = config['decoder_start_token_id']
        h = torch.zeros(config['num_decoder_layers'], 1, config['decoder_hidden_size'])
        c = torch.zeros(config['num_decoder_layers'], 1, config['decoder_hidden_size'])
        projected, h, c = decoder_step.execute([torch.tensor([[start_token]], dtype=torch.long), h, c])
        pred_state = torch.as_tensor(projected).contiguous()
        sequences = [start_token]
        frame_idx = 0
        first_step = True
        while frame_idx < max_frames:
            frame = enc_seq[:, frame_idx:frame_idx + 1, :]
            if not first_step and sequences[-1] != blank:
                projected, h, c = decoder_step.execute([torch.tensor([[sequences[-1]]], dtype=torch.long), h, c])
                pred_state = torch.as_tensor(projected).contiguous()
            logits = joint.execute([pred_state, frame])[0].reshape(-1)
            token_id = int(torch.as_tensor(logits[:vocab_size]).argmax())
            duration = int(torch.as_tensor(logits[vocab_size:]).argmax())
            sequences.append(token_id)
            if token_id == blank and duration == 0:
                duration = 1
            frame_idx += duration
            first_step = False

        return sequences

    def decode_transcript(self, processor, samples, encoder, decoder_step, joint, config):
        frames, take = ParakeetBundle.mel_window(processor, samples)
        enc_seq = torch.as_tensor(np.asarray(encoder.execute([frames])[0]))
        subsampling = config['subsampling_factor']
        real_frames = math.ceil(take / subsampling)
        limit = min(enc_seq.shape[1], real_frames + self.TDT_END_MARGIN)
        sequences = self.tdt_loop(enc_seq, decoder_step, joint, limit, config)
        emitted = [token for token in sequences if token != config['blank_token_id']]
        text = processor.decode([emitted], skip_special_tokens=True)
        if isinstance(text, list):
            text = text[0]

        return (text or '').strip(), len(samples) / ParakeetBundle.SAMPLE_RATE_HZ

    def score_pair(self, reference_text, hypothesis_text):
        ref_words = TextNormalization.normalize(self.UNKNOWN.sub(' ', reference_text or '')).split()
        hyp_words = TextNormalization.normalize(hypothesis_text or '').split()
        counts = WordErrorRate.edit_counts(ref_words, hyp_words)

        return {
            'hits': counts.hits,
            'substitutions': counts.substitutions,
            'deletions': counts.deletions,
            'insertions': counts.insertions,
            'refWords': len(ref_words),
        }

    @staticmethod
    def aggregate(counts):
        substitutions = sum(entry['substitutions'] for entry in counts)
        deletions = sum(entry['deletions'] for entry in counts)
        insertions = sum(entry['insertions'] for entry in counts)
        ref_words = sum(entry['refWords'] for entry in counts)
        errors = substitutions + deletions + insertions

        return {
            'wer': errors / ref_words if ref_words else None,
            'substitutions': substitutions,
            'deletions': deletions,
            'insertions': insertions,
            'refWords': ref_words,
            'errors': errors,
        }

    def build_extract_windows(self):
        import onnxruntime as ort
        from segment_histogram import SileroVad, SpeechCutterProbe

        samples, sample_rate = sf.read(str(self.EXTRACT_SOURCE), dtype='float32')
        session = ort.InferenceSession(str(self.VAD_ONNX), providers=['CPUExecutionProvider'])
        probabilities = SileroVad(session).probabilities(samples.astype(np.float32))
        probe = SpeechCutterProbe()
        groups = []
        for probability in probabilities:
            group = probe.cut(probability)
            if group:
                groups.append(group)
        final_group = probe.end_of_stream()
        if final_group:
            groups.append(final_group)
        groups = [group for group in groups if group]

        chunks = []
        for group in groups:
            current = []
            for span in group:
                if current and span[1] - current[0][0] > 28_000:
                    chunks.append(current)
                    current = []
                current.append(span)
            if current:
                chunks.append(current)
        windows = []
        for chunk in chunks:
            start_ms = min(span[0] for span in chunk)
            end_ms = max(span[1] for span in chunk)
            start_sample = int(start_ms * sample_rate / 1000)
            end_sample = min(int(end_ms * sample_rate / 1000), len(samples))
            windows.append(samples[start_sample:end_sample])

        return windows

    def encoder_reference(self, model, processor, samples):
        frames, _ = ParakeetBundle.mel_window(processor, samples)
        with torch.no_grad():
            encoded = model.encoder(frames)
            hidden = encoded.last_hidden_state if hasattr(encoded, 'last_hidden_state') else encoded
            projected = model.encoder_projector(hidden)

        return frames, projected

    def run(self) -> None:
        parser = argparse.ArgumentParser(description=__doc__)
        parser.add_argument('--bundle-dir', default=str(self.ROOT / 'fixtures-local' / 'parakeet-ultra-int8'))
        parser.add_argument('--cosine-min', type=float, default=0.99)
        parser.add_argument('--legacy20-max-wer', type=float, default=0.15)
        parser.add_argument('--extract-max-wer', type=float, default=0.20)
        parser.add_argument('--report', default=None)
        args = parser.parse_args()

        bundle_dir = Path(args.bundle_dir)
        started = time.perf_counter()
        bundle = ParakeetBundle(bundle_dir)
        bundle.verify_checksums()
        self.log(f'checksums OK ({len(ParakeetBundle.BUNDLE_FILES)} files)')
        config = json.loads((bundle_dir / 'generation_config.json').read_text(encoding='utf-8'))
        processor = AutoProcessor.from_pretrained(ParakeetBundle.PROCESSOR_ID)
        model = AutoModelForTDT.from_pretrained(ParakeetBundle.MODEL_ID, dtype=torch.float32)
        model.eval()
        from executorch.runtime import Runtime

        runtime = Runtime.get()
        encoder = runtime.load_program(str(bundle_dir / 'encoder.pte')).load_method('forward')
        decoder_step = runtime.load_program(str(bundle_dir / 'decoder.pte')).load_method('forward')
        joint = runtime.load_program(str(bundle_dir / 'joint.pte')).load_method('forward')

        parity = {}
        for window in (1, 5):
            samples, _ = sf.read(str(self.LEGACY20_DIR / f'window_{window:02d}.wav'), dtype='float32')
            frames, reference = self.encoder_reference(model, processor, samples)
            output = torch.as_tensor(np.asarray(encoder.execute([frames])[0]))
            cosine, max_abs = ParakeetBundle.encoder_parity(output, reference)
            parity[f'window_{window:02d}'] = {'cosine': round(cosine, 6), 'maxAbsDiff': round(max_abs, 5)}
            self.log(f'encoder int8 vs fp32 window_{window:02d}: cosine {cosine:.6f} max abs {max_abs:.4f}')
            if cosine < args.cosine_min:
                raise SystemExit(f'encoder cosine {cosine:.6f} below {args.cosine_min} on window_{window:02d}')
        del model

        legacy_counts = []
        total_audio = 0.0
        empty = 0
        for window in range(1, 21):
            samples, _ = sf.read(str(self.LEGACY20_DIR / f'window_{window:02d}.wav'), dtype='float32')
            text, audio_seconds = self.decode_transcript(processor, samples, encoder, decoder_step, joint, config)
            reference = (self.LEGACY20_REFERENCE_DIR / f'window_{window:02d}.txt').read_text(encoding='utf-8')
            legacy_counts.append(self.score_pair(reference, text))
            total_audio += audio_seconds
            empty += 0 if text else 1
        legacy = self.aggregate(legacy_counts)
        legacy['empty'] = empty
        self.log(
            f'legacy20: WER {legacy["wer"]:.2%} (S {legacy["substitutions"]/legacy["refWords"]:.2%} '
            f'/ D {legacy["deletions"]/legacy["refWords"]:.2%} / I {legacy["insertions"]/legacy["refWords"]:.2%}), '
            f'{legacy["refWords"]} words, {total_audio:.1f}s audio, {empty} empty'
        )
        if legacy['wer'] is None or legacy['wer'] > args.legacy20_max_wer:
            raise SystemExit(f'legacy20 WER {legacy["wer"]:.2%} above {args.legacy20_max_wer:.0%}')

        extract_windows = self.build_extract_windows()
        extract_texts = []
        for samples in extract_windows:
            text, _ = self.decode_transcript(processor, samples, encoder, decoder_step, joint, config)
            extract_texts.append(text)
        truth = json.loads(self.EXTRACT_TRUTH.read_text(encoding='utf-8'))
        truth_text = ' '.join(segment['text'] for segment in truth['segments'])
        extract = self.aggregate([self.score_pair(truth_text, ' '.join(extract_texts))])
        self.log(
            f'extract_w03: WER {extract["wer"]:.2%} (S {extract["substitutions"]/extract["refWords"]:.2%} '
            f'/ D {extract["deletions"]/extract["refWords"]:.2%} / I {extract["insertions"]/extract["refWords"]:.2%}) '
            f'on {len(extract_windows)} VAD windows'
        )
        if extract['wer'] is None or extract['wer'] > args.extract_max_wer:
            raise SystemExit(f'extract WER {extract["wer"]:.2%} above {args.extract_max_wer:.0%}')

        report = {
            'bundle': str(bundle_dir),
            'model': ParakeetBundle.MODEL_ID,
            'processor': ParakeetBundle.PROCESSOR_ID,
            'checksums': 'ok',
            'encoderParity': parity,
            'legacy20': legacy,
            'extractW03': {
                'wer': extract,
                'windows': [round(len(window) / ParakeetBundle.SAMPLE_RATE_HZ, 3) for window in extract_windows],
                'texts': extract_texts,
            },
            'elapsedSeconds': round(time.perf_counter() - started, 1),
        }
        report_path = Path(args.report) if args.report else bundle_dir / 'validation.json'
        report_path.write_text(json.dumps(report, indent=2) + '\n', encoding='utf-8')
        self.log(f'parity harness passed in {time.perf_counter() - started:.1f}s -> {report_path}')


if __name__ == '__main__':
    ParakeetUltraValidator().run()
