# Decoding – Whisper token choice

How one generated token is picked, and how a segment's tokens are generated.
Everything runs on the JS thread as plain classes; the native runs themselves
(`encode`, `fill_cross_kv`, `decode_step`) are awaited on the ExecuTorch
worker thread through `executeAsync`, so the UI stays responsive for the whole
segment without any worklet.

## Call order

1. `TokenGenerator.generate` – the prime+decode loop of one segment: encode,
   memorize, prime the prompt, then step until EOS, the memory cap or a
   stuck loop cut back to one pattern occurrence.
2. `NextTokenPicker.decideNextToken` – one step: the native TiroDsp picker
   runs the scan in Rust, or `TypeScriptTokenPicker.pick` takes over when the
   native module is absent.
3. `TypeScriptTokenPicker.pick` – grammar ranges first, mass gate on the raw
   scores, suppression on the pick only, then `DecodeStepReading.pickChosenToken`
   decides the winner and the confidence around it.
4. `TimestampGrammar.getAllowedRanges` (timestamp grammar), `SuppressedTokenLookup`
   suppression lookups, `TokenScoreShortlist` (the close-scoring tokens a step buffers
   for its confidence), `DecoderStepBuffer.prepare` (step buffers).

## Work objects

- `TokenScoreShortlist` – the tokens of one step scoring close to the best
  text score, trimmed when the list fills.
- `DecodeStepReading` – what one step read (best text, best timestamp,
  shortlist): the winner between text and timestamps and its confidence.
- `TextRangeReader` – the single pass over the allowed text range: raw best,
  pickable best and the close scores fed to the shortlist.

## Values

- `NextTokenRange`, `ChosenToken`, `NextTokenScoreVector`,
  `NextTokenRuleInput`, `BestTextToken`, `BestTimestampToken` – dataclasses
  exchanged between steps.
- `DecoderStepBuffer` – the five reusable step buffers (fields readonly,
  contents rewritten per step).
