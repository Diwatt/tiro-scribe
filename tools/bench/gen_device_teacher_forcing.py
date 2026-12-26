#!/usr/bin/env python3
"""Generate the device teacher-forcing fixtures for the 3.4 Pixel bench.

Replays the reference decoding loop (WhisperDecoder, greedy, same logit
processors) with the .pte programs under TURBO_ENCODER_PTE / TURBO_STATE_PTE,
and records, per window and per mode, every segment the decoder consumed: the
seek it started at and the FULL token sequence (prompt + generated + the
terminating token the last step predicted).

The TS harness replays exactly these steps with the same token ids, so the
number of encode/fill_cross_kv/decode_step calls on the device matches a free
decoding run. Argsmax computed by the harness are compared against each next
token for a cross-device sanity check.

Output: fixtures-local/device_teacher_forcing.json
  { "suppress_tokens": [...],
    "modes": { "notimestamps": { "window_01": [ {"seek": 0, "tokens": [...]} ] },
               "timestamps":  { ... } } }
"""

import argparse
import json
import sys
import time
from pathlib import Path

import torch

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / 'export'))

from whisper_contract import WhisperContract, WhisperPrograms  # noqa: E402
from whisper_decode import WhisperDecoder  # noqa: E402


class TeacherForcingGenerator:
    NB_WINDOWS = 20
    MODES = ('notimestamps', 'timestamps')
    ENCODER_PTE = WhisperDecoder.ENCODER_PTE
    STATE_PTE = WhisperDecoder.STATE_PTE

    def decode_window_recording(self, decoder: WhisperDecoder, waveform, mode, suppress_ids,
                                max_new_tokens, cache_length):
        """WhisperDecoder.decode_window with segment recording (same rules, one
        branch per stop).

        Each segment is recorded as its starting seek and the full consumed
        token list. The list ends with the EOS only when the last predicted
        token was EOS: otherwise the cutoff step already produced the last
        listed token, and there is one fewer step than list length. run()
        asserts the concatenation equals the validated decode_window() output,
        so recording drift cannot go unnoticed."""
        prompt = WhisperContract.build_prompt(mode)
        programs = decoder.programs
        total_frames = int(waveform.shape[0]) * 100 // WhisperContract.SAMPLE_RATE
        seek_frames = 0
        segments: list[dict] = []

        while seek_frames < total_frames:
            seek_tensor = torch.tensor([seek_frames], dtype=torch.int64)
            encodings = programs.encoder.execute([waveform, seek_tensor])[0]
            programs.fill.execute([encodings])

            tokens = list(prompt)
            generated: list[int] = []
            position = 0
            last_predicted: int | None = None
            while True:
                logits = WhisperContract.execute_step(programs.step, tokens[position], position)
                is_first_generated_step = position + 1 == len(prompt)
                logits = decoder.apply_logit_processors(
                    logits, generated, is_first_generated_step, mode, list(suppress_ids)
                )
                predicted = int(logits.argmax())
                last_predicted = predicted
                position += 1
                if position < len(tokens):
                    continue
                if predicted == WhisperContract.EOS:
                    break
                generated.append(predicted)
                tokens.append(predicted)
                if len(generated) >= max_new_tokens or position >= cache_length:
                    break

            if last_predicted == WhisperContract.EOS:
                tokens.append(last_predicted)
            segments.append({'seek': seek_frames, 'tokens': tokens})

            if last_predicted == WhisperContract.EOS:
                seek_frames = decoder.next_seek(generated, seek_frames, total_frames)
                if seek_frames >= total_frames:
                    break
            else:
                new_seek = decoder.next_seek(generated, seek_frames, total_frames)
                if new_seek > seek_frames:
                    seek_frames = new_seek
                else:
                    break

        return segments

    def cross_check_segments(self, recorded: list[dict], reference_tokens: list[int], prompt_length: int) -> None:
        """Assert the recorded segments replay to the validated reference tokens."""
        replayed: list[int] = []
        for segment in recorded:
            produced = segment['tokens'][prompt_length:]
            if produced and produced[-1] == WhisperContract.EOS:
                produced = produced[:-1]
            replayed.extend(produced)
        if replayed != list(reference_tokens):
            raise RuntimeError(
                f'Recorded segments replay to {len(replayed)} tokens but the '
                f'reference loop produced {len(reference_tokens)} — recording drifted'
            )

    def run(self) -> int:
        parser = argparse.ArgumentParser()
        parser.add_argument('--mode', default='both', choices=['notimestamps', 'timestamps', 'both'])
        parser.add_argument('--windows', default=','.join(str(index) for index in range(1, self.NB_WINDOWS + 1)))
        arguments = parser.parse_args()
        modes = self.MODES if arguments.mode == 'both' else (arguments.mode,)
        window_indices = [int(value) for value in arguments.windows.split(',')]

        suppress_tokens = WhisperContract.read_suppress_tokens(WhisperContract.MODEL_DIR)
        programs = WhisperPrograms.load(self.ENCODER_PTE, self.STATE_PTE)
        decoder = WhisperDecoder(programs)

        fixtures: dict[str, dict[str, list[dict]]] = {mode: {} for mode in modes}
        for window_index in window_indices:
            window_name = f'window_{window_index:02d}'
            path = f'fixtures-local/podcast_windows/source/{window_name}.wav'
            audio, sample_rate = WhisperContract.read_wave(path)
            assert sample_rate == WhisperContract.SAMPLE_RATE
            waveform = WhisperContract.center_pad(torch.from_numpy(audio))

            for mode in modes:
                prompt_length = 3 if mode == 'timestamps' else 4
                started = time.perf_counter()
                segments = self.decode_window_recording(
                    decoder, waveform, mode, suppress_tokens, WhisperContract.MAX_NEW_TOKENS, WhisperContract.CACHE_LENGTH
                )
                reference_tokens, _ = decoder.decode_window(
                    waveform, mode, suppress_tokens, WhisperContract.MAX_NEW_TOKENS, WhisperContract.CACHE_LENGTH
                )
                self.cross_check_segments(segments, reference_tokens, prompt_length)
                elapsed = time.perf_counter() - started
                fixtures[mode][window_name] = segments
                total_tokens = sum(len(segment['tokens']) - 1 for segment in segments)
                print(
                    f'{window_name} {mode}: {len(segments)} segment(s), '
                    f'{total_tokens} decode steps, {elapsed:.2f}s',
                    flush=True,
                )

        output_path = 'fixtures-local/device_teacher_forcing.json'
        with open(output_path, encoding='utf-8', mode='w') as handle:
            json.dump(
                {
                    'suppress_tokens': suppress_tokens,
                    'encoders': {'encoder': self.ENCODER_PTE, 'state': self.STATE_PTE},
                    'modes': fixtures,
                },
                handle,
                ensure_ascii=False,
            )
        print(f'wrote {output_path}')
        return 0


if __name__ == '__main__':
    raise SystemExit(TeacherForcingGenerator().run())
