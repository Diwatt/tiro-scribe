# Whisper

The Whisper model's input conditioning and next-token rules, ported from the
TypeScript classes under `src/InferenceModel/Asr/Whisper/`. The decode loop itself
stays in the app on the ExecuTorch worker thread; this crate owns the per-segment
input conditioning and the per-step token choice, both synchronous.

## Call order

1. `AsrWaveformPreparer.prepare` – one segment's samples: level toward -20 dBFS,
   soft-knee limiting, padding to the frozen segment and range validation.
2. `NextTokenPicker.pick` – one decode step: grammar range first, mass gate on the
   raw scores, suppression on the pick only, confidence around the winner.
3. `TimestampGrammar.get_allowed_range`, `SuppressedTokenLookup::from_setting`,
   `ScoreMassAccumulator` – the per-step grammar, suppression table and exact
   log-sum-exp accumulation.

## Actors

| File | Role |
|---|---|
| `asr_waveform_preparer.rs` | Conditions one segment of samples for the encoder. |
| `gain_policy.rs` | Decides the gain a take needs: silence floor, target RMS, +18 dB cap. |
| `soft_knee.rs` | Soft-knee saturation curve applied to amplified peaks. |
| `decoding/next_token_picker.rs` | Picks the next token and measures its exact log-probability. |
| `decoding/timestamp_grammar.rs` | Carves the allowed text and timestamp ranges out of the vocabulary. |

## Working objects

| File | Holds |
|---|---|
| `decoding/suppressed_token_lookup.rs` | Stack bitmask of the suppressed tokens for one step. |
| `decoding/token_bitmask.rs` | One bit per token id, on the stack, built from a token id list. |
| `decoding/score_mass_accumulator.rs` | Streaming log-sum-exp of the scores read so far. |

## Values

| Group | Classes |
|---|---|
| Waveform conditioning | `waveform_take.rs` (`WaveformTake`), `waveform_level.rs` (`WaveformLevel`), `waveform_gain.rs` (`WaveformGain`) |
| Model configuration | `whisper_model_setting.rs` (`WhisperModelSetting`), `decoding/token_rule.rs` (`TokenRule`) |
| Decode step input | `decoding/grammar_state.rs` (`GrammarState`), `decoding/next_token_score_vector.rs` (`NextTokenScoreVector`) |
| Decode step result | `decoding/chosen_token.rs` (`ChosenToken`), `decoding/next_token_range.rs` (`NextTokenRange`), `decoding/best_text_token.rs` (`BestTextToken`), `decoding/best_timestamp_token.rs` (`BestTimestampToken`), `decoding/decode_step_reading.rs` (`DecodeStepReading`) |
