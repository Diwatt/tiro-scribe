# LlmArbitration

Builds the pure inputs of the J4 semantic arbitration (`docs/LIVE_PIPELINE.md` § 6): which diarization
turns the LLM must look at, and what bounded prompt carries them. Nothing here loads a model — the
output is a list of `LlmArbitrationRequest`, fully testable in Jest.

## Vocabulary

- **Motive** — why a turn may need a decision: `Unattributed` (no therapist or patient label),
  `MixedVoices` (a measured majority under the purity threshold) or `GrayBand` (a confidence under the
  diarization's net-margin gate). A confident mono-voice turn has no motive and is never moved.
- **Turn** — one transcript turn with its motive, `null` when the diarization is trusted. Every turn
  is carried, so a purely semantic inconsistency (an acoustic confidence that stays high) still reaches
  the LLM. `isCandidate()` marks the turns whose motive already backs a relabel; a turn without a
  motive may still flip, but only on an explicit semantic rule confirmed across overlapping groups.
- **Group** — the turns one request carries, context and overlap included.
- **Split** — the whole transcript cut into chronological groups, plus the turns the token budget
  refused.
- **Overlap** — the last `OVERLAP_TURNS` (3) turns of one group open the next, so a two-to-four line
  exchange is never cut on a boundary.
- **Split** — cutting a mixed-voices turn in two at a word index, without generating text or time: the second half starts at that word, the first keeps the space before it, and the two texts concatenate back to the parent's exact value.
- **Token budget** — the estimated cost of the turns, read by range. The ratio depends on the locale
  (English ~4 characters per token, French ~3.5, unknown language takes the lower one).

## Actors

Stateless, registered in the Container, in call order.

| File | Role |
|---|---|
| `LlmArbitrationClassifier` | Answers the motive of one turn, or null when the turn needs no arbitration. |
| `LlmArbitrationGrouper` | Cuts the whole transcript into chronological groups under `MAX_REQUEST_TOKENS` and `MAX_REQUEST_TURNS`, on whole turns, sharing their last three turns; a turn too large on its own is counted as excluded, never truncated. |
| `LlmArbitrationRequestBuilder` | The pass: classifies every turn, groups them, and assembles one `LlmArbitrationRequest` per group with the collation delta of its own turns. |
| `SpeakerArbitrationPrompt` | Renders one request into the versioned prompt: turns numbered from 1 with their motive, label and evidence, the delta, and the strict JSON answer contract. The model answers numbers, never turn ids and never text. |
| `SpeakerArbitrationReply` | The strict parser: fenced JSON unwrapped, the short index mapped back to the real turn id, `reason` optional (acoustic uncertainty by default), free text, unknown field, index outside the request or unknown speaker rejected - the caller keeps the status quo. |
| `SpeakerArbitrationConsensus` | The cross-group guard: a candidate takes its decision unless two groups contradict; a trusted turn moves only on dialogue coherence, with every proposing group in agreement. A split needs the same word index and speakers everywhere, and no turn is both relabelled and split. |

## Values (`Value/`)

Immutable data with their own small rules, no I/O, no orchestration.

| Group | Classes |
|---|---|
| Classification | `LlmArbitrationMotive`, `LlmArbitrationTurn` (the turn and its motive, `null` when trusted) |
| Cutting | `TurnTokenBudget`, `LlmArbitrationGroup`, `LlmArbitrationSplit` |
| Answering | `SpeakerArbitrationDecision` (turn, speaker, reason), `SpeakerArbitrationReason`, `SpeakerArbitrationSplitDecision` (turn, word index, two speakers), `SpeakerArbitrationContext` (printed indexes, word timelines, splittable turns), `SpeakerArbitrationAnswers` (parsed answers and rejected count), `SpeakerArbitrationVerdict` (accepted relabels and splits) |
| Splitting | `TurnWordTimeline` (word offsets and split instant), `SpeechTurnCut` (instant and both texts) |
| Output | `LlmArbitrationRequest` (turns with their motives, delta filtered to them, locale) |

## Not here

The collation delta is rendered by `CollationDeltaFormatter` (`../Collation`), restricted to a group's
turns by `CollatedTranscript.restrictTo`. `SpeechTurn` (`src/Entity`) is the persisted turn the
classification reads; `MeasuredSpeechEvidence` carries the purity the `MixedVoices` motive tests.
`SpeakerArbitrationStep` (`../Step`) drives the whole pass through the throttle: it declares the `llm`
capability and never owns the model lifecycle.
