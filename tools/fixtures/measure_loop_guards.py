#!/usr/bin/env python3
"""Loop-guard audit over the v3 windows — the TS WhisperTranscriber guards.

Replicates the production TS loop 1:1 under the exported .pte pair (single
encode, single fill_cross_kv, one continuous decode with the timestamps
prompt, HF logit processors, memory cap = CACHE_LENGTH - len(prompt)), then
measures the guards on the SAME greedy stream:

  pass guarded — exact TS semantics: at each step top, EOS check first, then
                 stuck_block_length (blocks 2..16, 3x when <= 4 else 2x) or
                 the compression check (last 32 tokens, distinct ratio > 1.35);
                 on trigger the decode STOPS, exactly like production (the
                 rest of the window is lost).
  pass free    — same stream without guards: identical tokens until the
                 guarded stop, then continues to EOS/cap. The delta is exactly
                 the text a trigger loses.

Each window gets the trigger record (guard, block length / ratio, kept text
after the TS trim, lost text, lost audio ms from the timestamp tokens) plus
near-miss statistics of the free stream (max back-to-back repetitions per
block length, max rolling-32 compression ratio) so thresholds can be retuned
from data instead of taste.

Usage:
  tools/.venv/bin/python tools/fixtures/measure_loop_guards.py
  TURBO_ENCODER_PTE / TURBO_STATE_PTE override the variant (default int8 v2,
  the one the device bench validated at 98 %).
Output: fixtures-local/loop_guards_v3_report.json
"""

import json
import sys
from pathlib import Path

import torch
from transformers import AutoTokenizer

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / 'export'))

from whisper_contract import WhisperContract, WhisperPrograms  # noqa: E402
from whisper_decode import WhisperDecoder  # noqa: E402


class LoopGuardAuditor:
    FIXTURES = Path('fixtures-local')
    ENCODER_PTE = WhisperContract.resolve_program_path('encode', '8da8w-v2')
    STATE_PTE = WhisperContract.resolve_program_path('state', '8da8w-v2')
    WINDOWS_DIR = FIXTURES / 'podcast_windows' / 'v3'
    REPORT_PATH = FIXTURES / 'loop_guards_v3_report.json'
    PROMPT = WhisperContract.build_prompt('timestamps')

    # The TS guards, verbatim (WhisperTranscriber constants).
    SHORT_BLOCK_MAX_LENGTH = 4
    SHORT_LOOP_BLOCK_REPETITIONS = 3
    LONG_LOOP_BLOCK_REPETITIONS = 2
    LOOP_REVIEW_TOKENS = 32
    LOOP_COMPRESSION_RATIO = 1.35
    SHORT_LOOP_MAX_BLOCK_LENGTH = LOOP_REVIEW_TOKENS // 2

    def stuck_block_length(self, generated):
        for block_length in range(2, self.SHORT_LOOP_MAX_BLOCK_LENGTH + 1):
            repetitions = (
                self.SHORT_LOOP_BLOCK_REPETITIONS
                if block_length <= self.SHORT_BLOCK_MAX_LENGTH
                else self.LONG_LOOP_BLOCK_REPETITIONS
            )
            if WhisperContract.block_repeats(generated, block_length, repetitions):
                return block_length
        return None

    def compression_ratio(self, generated):
        recent = generated[-self.LOOP_REVIEW_TOKENS:]
        if len(recent) < self.LOOP_REVIEW_TOKENS:
            return None
        return len(recent) / len(set(recent))

    def cut_repeated_block(self, tokens, stuck_block_length_value):
        """The TS cutRepeatedBlock: keep one occurrence of the stuck block."""
        if stuck_block_length_value is None:
            return list(tokens)
        repetitions = (
            self.SHORT_LOOP_BLOCK_REPETITIONS
            if stuck_block_length_value <= self.SHORT_BLOCK_MAX_LENGTH
            else self.LONG_LOOP_BLOCK_REPETITIONS
        )
        dropped = stuck_block_length_value * (repetitions - 1)
        return list(tokens[:-dropped]) if dropped else list(tokens)

    def run_pass(self, programs: WhisperPrograms, waveform, suppress_ids, guarded):
        """The TS generateTokens: one encode, one fill, prompt priming, one loop."""
        encodings = programs.encoder.execute([waveform, torch.tensor([0], dtype=torch.int64)])[0]
        programs.fill.execute([encodings])

        nb_max_generated = WhisperContract.CACHE_LENGTH - len(self.PROMPT)
        generated = []
        position = 0
        last = None
        for prompt_position in range(len(self.PROMPT)):
            logits = WhisperContract.execute_step(programs.step, self.PROMPT[prompt_position], position)
            position += 1
            if prompt_position + 1 < len(self.PROMPT):
                continue
            logits = WhisperDecoder.apply_logit_processors(logits, generated, True, 'timestamps', suppress_ids)
            last = int(logits.argmax())
            generated.append(last)

        trigger = None
        while len(generated) < nb_max_generated:
            if last == WhisperContract.EOS:
                break
            stuck = self.stuck_block_length(generated)
            ratio = self.compression_ratio(generated)
            ratio_fires = ratio is not None and ratio > self.LOOP_COMPRESSION_RATIO
            if guarded and (stuck is not None or ratio_fires):
                trigger = {
                    'guard': 'block' if stuck is not None else 'compression',
                    'blockLength': stuck,
                    'ratio': ratio,
                    'step': len(generated),
                }
                break
            logits = WhisperContract.execute_step(programs.step, last, position)
            position += 1
            logits = WhisperDecoder.apply_logit_processors(logits, generated, False, 'timestamps', suppress_ids)
            last = int(logits.argmax())
            generated.append(last)

        return generated, trigger

    def max_repetitions_by_block_length(self, stream):
        """Max back-to-back repetitions of the same block observed at any stream
        end, per block length — the near-miss distribution for threshold tuning."""
        stats = {}
        for block_length in range(2, self.SHORT_LOOP_MAX_BLOCK_LENGTH + 1):
            threshold = (
                self.SHORT_LOOP_BLOCK_REPETITIONS
                if block_length <= self.SHORT_BLOCK_MAX_LENGTH
                else self.LONG_LOOP_BLOCK_REPETITIONS
            )
            best = 0
            for end in range(block_length, len(stream) + 1):
                count = 1
                while True:
                    required = block_length * (count + 1)
                    if end < required:
                        break
                    reference = stream[end - block_length:end]
                    previous = stream[end - required:end - block_length * count]
                    if previous != reference:
                        break
                    count += 1
                best = max(best, count)
            stats[str(block_length)] = {
                'maxRepetitions': best,
                'firesAtCurrentThreshold': best >= threshold,
            }
        return stats

    def max_compression_ratio(self, stream):
        best = None
        for end in range(self.LOOP_REVIEW_TOKENS, len(stream) + 1):
            recent = stream[end - self.LOOP_REVIEW_TOKENS:end]
            ratio = len(recent) / len(set(recent))
            best = ratio if best is None else max(best, ratio)
        return best

    def run(self) -> None:
        suppress_ids = WhisperContract.read_suppress_tokens(WhisperContract.MODEL_DIR)
        tokenizer = AutoTokenizer.from_pretrained(WhisperContract.MODEL_DIR)
        programs = WhisperPrograms.load(self.ENCODER_PTE, self.STATE_PTE)

        window_records = json.loads((self.WINDOWS_DIR / 'windows.json').read_text(encoding='utf-8'))
        durations_ms = {record['window']: record['durationMs'] for record in window_records}

        report = []
        for wav_path in WhisperContract.sorted_window_paths(self.WINDOWS_DIR):
            window = WhisperContract.window_number(wav_path)
            waveform = WhisperContract.read_window_waveform(wav_path)

            guarded, trigger = self.run_pass(programs, waveform, suppress_ids, guarded=True)
            free, free_trigger = self.run_pass(programs, waveform, suppress_ids, guarded=False)
            assert free_trigger is None, 'free pass must never trigger'
            assert free[:len(guarded)] == guarded, f'window {window}: guarded stream diverged from the free one'

            kept_tokens = self.cut_repeated_block(guarded, trigger['blockLength']) if trigger else guarded
            lost_ids = free[len(guarded):] if trigger else []
            report.append({
                'window': window,
                'durationMs': durations_ms[window],
                'trigger': trigger,
                'nbTokensGuarded': len(guarded),
                'nbTokensFree': len(free),
                'keptText': tokenizer.decode(
                    [token for token in kept_tokens if token != WhisperContract.EOS], skip_special_tokens=True
                ).strip(),
                'lostText': tokenizer.decode(lost_ids, skip_special_tokens=True).strip(),
                'guardedAudioMs': WhisperContract.last_audio_ms(guarded),
                'freeAudioMs': WhisperContract.last_audio_ms(free),
                'nearMiss': {
                    'maxRepetitionsByBlockLength': self.max_repetitions_by_block_length(free),
                    'maxCompressionRatio': self.max_compression_ratio(free),
                },
            })
            mark = f"TRIGGER {trigger['guard']}" if trigger else 'clean'
            print(f"[w{window:02d}] {mark} guarded={len(guarded)} free={len(free)} tokens")

        self.REPORT_PATH.write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding='utf-8')

        triggers = [record for record in report if record['trigger']]
        print(f"\n{len(triggers)} triggers / {len(report)} windows — report: {self.REPORT_PATH}")
        for record in triggers:
            trigger = record['trigger']
            detail = (
                f"block {trigger['blockLength']}"
                if trigger['guard'] == 'block'
                else f"ratio {trigger['ratio']:.2f}"
            )
            print(f"  w{record['window']:02d} {trigger['guard']} ({detail}) at step {trigger['step']}")
            print(f"    kept: {record['keptText'][:160]}")
            if record['lostText']:
                print(f"    LOST: {record['lostText'][:160]}")


if __name__ == '__main__':
    LoopGuardAuditor().run()
