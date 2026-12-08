# Fusion

Joins the reference transcript (Whisper, the text of record) with every native track persisted
during the capture (`docs/LIVE_PIPELINE.md` § 5, J3.2 tranche A). The reference text is never
rewritten: a track only contributes word bounds, coverage, confidence and divergence.

## Vocabulary

- **Reference** — the text of record for a turn: Whisper today. Its text is never rewritten; everything
  else hangs off it.
- **Track** — one *extra* transcription source of the same audio, an on-device engine
  (`speech-transcriber`, `soda`). A track brings no text of record, only dated words and a capability
  (`TrackMode`: complete, partial, absent). The multitrack image: same recording, one lane per engine.
- **Signal** — what a track brings to a turn *instead of text*: whether it spells the same words
  (`TurnAgreement`), how much of the reference it covers (`coverage`), and its own word confidence when
  it publishes one (`confidenceMean`). A silent track yields no signal, never a zero.
- **Divergence** — a word the sources spell differently: the reference word and the variant of every
  track that disagrees (`DivergentWord`).
- **Insertion** — a track word with no reference counterpart, and the reference position it falls at
  (`TrackWordInsertion`).

## Actors

The six classes that do something, in call order.

| File | Role |
|---|---|
| `TranscriptFusion` | The pass: sorts the turns, gives each track its reader, assembles every track into every turn, returns the `FusionTranscript`. |
| `WordBreaker` | Splits a text into comparable words (case lowered, diacritics stripped) and remembers the track word behind each one. |
| `WordAligner` | Aligns one track's words against one reference turn (Needleman-Wunsch); equal words pair, different words never do. |
| `TrackWordReader` | Reads one track's words turn after turn: the ±500 ms window, minus the words already matched. |
| `TurnAssembler` | Assembles one turn from the track alignments: the first track dates a word, extra words become variants, unmatched words are flagged. |
| `FusionDeltaFormatter` | Renders the bounded text the arbitration prompt appends: one header, one line per divergent turn, five words max. |

## Values (`Value/`)

Data with their own small rules, no I/O, no orchestration. The name reads
`{stage}{subject}`, the subject being the word the actors use.

| Stage | Prefix | Classes |
|---|---|---|
| Input | `Track*` | `FusionRequest`, `Track` (a declared engine and what it can publish), `TrackWord` (a word as one engine spelled it) |
| Comparison | `Compared*` | `ComparedWord` (the word the alignment compares) |
| Alignment | `Word*`, `Track*` | `WordAlignment` (one alignment's outcome), `TrackWordInsertion` (a track word with no counterpart) |
| Signal | `Track*`, `Turn*` | `TrackMode` (complete, partial, absent), `TrackSignal` (agreement, coverage and confidence of one track on one turn), `TurnAgreement` (agreed, divergent, reference-only) |
| Divergence | `Divergent*` | `DivergentWord` (the reference word and its variants) |
| Output | `Fusion*` | `FusionWord`, `FusionTurn`, `FusionTranscript` |

## Not here

`Transcription` (`src/Entity`) is the persisted ASR record. `FusionTranscript` is the in-memory
fusion artifact, never stored as such.
