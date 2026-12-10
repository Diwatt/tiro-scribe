# LlmArbitration

Builds the pure inputs of the J4 semantic arbitration (`docs/LIVE_PIPELINE.md` § 6): which diarization
turns the LLM must decide, and what bounded prompt carries them. Nothing here loads a model — the
output is a list of `LlmArbitrationRequest`, fully testable in Jest.

## Vocabulary

- **Motive** — why a turn is uncertain: `Unattributed` (no therapist or patient label), `MixedVoices`
  (a measured majority under the purity threshold) or `GrayBand` (a confidence under the diarization's
  net-margin gate). A confident mono-voice turn has no motive and stays out.
- **Group** — the turns one request carries: the candidates it covers and the first and last turn it
  includes, context included.
- **Split** — the whole session grouped into chronological groups, plus the candidates the token budget
  refused.
- **Token budget** — the estimated cost of the turns, read by range. The ratio depends on the locale
  (English ~4 characters per token, French ~3.5, unknown language takes the lower one).

## Actors

Stateless, registered in the Container, in call order.

| File | Role |
|---|---|
| `LlmArbitrationClassifier` | Answers the motive of one turn, or null when the turn needs no arbitration. |
| `LlmArbitrationGrouper` | Groups the candidates into chronological groups under `MAX_REQUEST_TOKENS`, two context turns each side; a candidate too large on its own is counted as excluded, never truncated. |
| `LlmArbitrationRequestBuilder` | The pass: classifies, groups, and assembles one `LlmArbitrationRequest` per group with the collation delta of its own turns. |

## Values (`Value/`)

Immutable data with their own small rules, no I/O, no orchestration.

| Group | Classes |
|---|---|
| Classification | `LlmArbitrationMotive`, `LlmArbitrationCandidate` (motive and turn), `LlmArbitrationCandidateIndex` (candidate and its position in the transcript) |
| Cutting | `TurnTokenBudget`, `LlmArbitrationGroup`, `LlmArbitrationSplit` |
| Output | `LlmArbitrationRequest` (turns in reading order, candidates, delta, locale) |

## Not here

The collation delta is rendered by `CollationDeltaFormatter` (`../Collation`), restricted to a group's
turns by `CollatedTranscript.restrictTo`. `SpeechTurn` (`src/Entity`) is the persisted turn the
classification reads; `MeasuredSpeechEvidence` carries the purity the `MixedVoices` motive tests.
