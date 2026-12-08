# Cut

Turns the stream into the phrases the ASR transcribes: the VAD never drops audio, it only
anchors segment boundaries inside real pauses, and the cutter decides where a spoken phrase
closes. Two lifecycles — the live capture and the background pass — drive the same stack.

## Actors

In call order.

| File | Role |
|---|---|
| `RecordingCutter` | The shared cut path: opens the encrypted recording, decrypts and converts the chunks, frames them, and hands out each `CutPhrase` the `AudioCutter` closes. `cutAll()` is the one-shot generator of the live passes, `open()` the cut held open by the background pass. |
| `ResumableRecordingCutter` | The background lifecycle: consumes one decrypted chunk per call and returns the phrases that chunk closed. VAD state, framer leftover and open phrase survive between calls, so the result is identical to an uninterrupted run. |
| `LiveRecordingCutter` | The live lifecycle: the same production stack fed one plaintext lot at a time while the recording runs, so the live card shares the encrypted recording's sample counter. |
| `AudioCutter` | The phrase state machine: voice starts, each segment is appended to the open `AudioPhrase`, and a policy boundary (real pause, energy minimum, stream end) closes it. |
| `VadFramer` | Frames free-size stream chunks into whole VAD windows, carrying leftover samples across chunks so nothing is lost or duplicated. |
| `AudioPhrase` | The open spoken phrase: the stored segments, their voicing and the stream geometry; flushing it produces one `CutPhrase`. |
| `CutPhraseBuilder` | Pure mechanics: holds the continuous run of segments, commits the ones a flush asks for, keeps the tail for the next input. |
| `AudioPhraseSplitPointFinder` | Where to split a phrase that outgrew the frozen ASR input: the quietest frame of the policy search tail, preferring non-voiced frames, never past the max phrase. |

## Working objects

Mutable state for one cut, owned by an actor, never registered in the Container.

| File | Holds |
|---|---|
| `AudioPhraseVoicing` | One voicing flag per frame; answers the closing-gap questions. |
| `PreRoll` | The padding exchanged between phrases. |

## Values (`Value/`)

Immutable data with their own small rules, no I/O, no orchestration.

| Stage | Classes |
|---|---|
| Policy | `AudioCutterPolicy` (every threshold in milliseconds, independent from the VAD window size) |
| Phrase under construction | `AudioPhraseFrame` (one stored segment and whether it was voiced) |
| Output | `AudioSegment` (one contiguous stream slice with its stream bounds), `CutPhrase` (the audio of one ASR inference: one segment, spans and `voicedMs`) |

## Not here

`RecordingSampleReader` (`src/Pipeline/Recording`) reads the decrypted samples; `SpeechTurn`
(`src/Entity`) is the transcript-level utterance persisted after ASR.
