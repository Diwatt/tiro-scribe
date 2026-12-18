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
2. `NextTokenPicker.decideNextToken` – one step: grammar ranges first, mass
   gate on the raw scores, suppression on the pick only, confidence around
   the winner.
3. `TimestampGrammar.getAllowedRanges` (timestamp grammar), `SuppressedTokenLookup`
   suppression lookups, `TokenScoreShortlist` (the close-scoring tokens a step buffers
   for its confidence), `DecoderStepBuffer.prepare` (step buffers).

## Work objects

- `TokenScoreShortlist` – the tokens of one step scoring close to the best
  text score, trimmed when the list fills.

## Values

- `NextTokenRange`, `ChosenToken`, `NextTokenScoreVector`,
  `NextTokenRuleInput`, `BestTextToken`, `BestTimestampToken` – dataclasses
  exchanged between steps.
- `DecoderStepBuffer` – the five reusable step buffers (fields readonly,
  contents rewritten per step).
