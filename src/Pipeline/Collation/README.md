# Collation

Collates every native track persisted during the capture against the reference transcript (Whisper,
the text of record) — `docs/LIVE_PIPELINE.md` § 5, J3.2 tranche A. The word comes from textual
criticism: witnesses are compared with a base text and their variant readings are recorded, the base
text is never rewritten. Here a track only contributes word bounds, coverage, confidence and variant
readings.

## Vocabulary

- **Reference** — the base text for a turn: Whisper today. Its text is never rewritten; everything
  else hangs off it.
- **Track** — one *extra* transcription source of the same audio, an on-device engine
  (`speech-transcriber`, `soda`). A track brings no text of record, only dated words and a capability
  (`TrackMode`: complete, partial, absent). The multitrack image: same recording, one lane per engine.
- **Signal** — what a track brings to a turn *instead of text*: whether it spells the same words
  (`TurnAgreement`), how much of the reference it covers (`coverage`), and its own word confidence when
  it publishes one (`confidenceMean`). A silent track yields no signal, never a zero.
- **Variant reading** — a place where the tracks read the reference differently: the reference word
  (null when only a track heard one) and the `WordVariant` of every track that disagrees
  (`VariantReading`).
- **Insertion** — a track word with no reference counterpart, and the reference position it falls at
  (`TrackWordInsertion`).

## Actors

Stateless, registered in the Container, in call order.

| File | Role |
|---|---|
| `TrackStatementReader` | Rebuilds the persisted native tracks of an encounter (tranche A2): groups the stored statements by engine and shifts the engine clock onto the session timeline. |
| `TranscriptCollator` | The pass: sorts the turns, collates every track into every turn, returns the `CollatedTranscript`. |
| `TranscriptDoubtFinder` | The surgical J3.2 witness: reads a `CollatedTranscript` and reports native speech the reference missed and turns a confident engine reads very differently — it never rewrites the text. |
| `WordBreaker` | Splits a text into comparable words (case lowered, diacritics stripped) and remembers the track word behind each one. |
| `WordAligner` | Aligns one track's words against one reference turn (Needleman-Wunsch); equal words pair, different words never do. |
| `CollationDeltaFormatter` | Renders the bounded text the arbitration prompt appends: one header, one line per divergent turn, five variant readings max. |

## Working objects

Mutable state for one pass, created by `TranscriptCollator`, never registered in the Container.

| File | Holds |
|---|---|
| `UnclaimedWordCollection` | The words of one track no turn has claimed yet: `findNear(turn)` gives the ±500 ms window, `claim(words)` removes the matched ones. |
| `TurnAssembler` | One turn under assembly: the first track dates a word, extra words become variants, unmatched words are flagged. |

## Values (`Value/`)

Immutable data with their own small rules, no I/O, no orchestration. The name says the role of the
data, not the stage that produced it.

| Group | Classes |
|---|---|
| Input | `CollationRequest`, `Track` (a declared engine and what it can publish) |
| Comparison | `ComparedWord` (the normalized word the alignment compares) |
| Alignment | `WordAlignment` (one alignment's result), `TrackWordInsertion` (a track word with no counterpart) |
| Signal | `TrackMode` (complete, partial, absent), `TrackSignal` (agreement, coverage and confidence of one track on one turn), `TurnAgreement` (agreed, divergent, reference-only), `WitnessCause` (the kind of doubt and its structured reason) |
| Variants | `VariantReading` (the reference word and its variants), `WordVariant` (one track's spelling of a word) |
| Output | `ReferenceTurn` (the reference turn the collation never rewrites), `CollatedWord`, `CollatedTurn`, `CollatedTranscript` |

## Not here

`Transcription` (`src/Entity`) is the persisted ASR record. `SpeechTrackStatement` (`src/Entity`) is the
persisted native track — one row per finalized statement, read back by `TrackStatementReader`.
`CollatedTranscript` is the in-memory collation artifact, never stored as such.
