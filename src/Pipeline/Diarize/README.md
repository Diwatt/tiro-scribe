# Diarize

Second pipeline pass: replays the encrypted recording, measures one voiceprint per phrase,
splits the encounter across its own voices, names them against the enrolled therapist and
attributes every dated text job. Doubt never names a therapist.

## Actors

In call order.

| File | Role |
|---|---|
| `EncounterDiarizerFactory` | Wires the reserved models of a granted job into an `EncounterDiarizer`: the vad capability drives a `RecordingCutter` with the diarization calibration, the `VoiceRecognizer` embeds every phrase and names the session's voices, the diarizer attributes the text jobs. The models come from the job's reservation, never a second load. |
| `EncounterDiarizer` | Attributes each dated text job to the therapist or the patient: the majority speaker of its interval, a diluted confidence for a job straddling two speakers, every job patient when the replay measured no voice. The patient centroid leaves the session only as the encrypted biocode the encounter carries forward. |
| `TurnSpeakerReviser` | The session-wide correction the per-turn vote cannot make: a two-voice split computed on the long turns only (`TurnSelection`), re-labeling just those turns and anchoring the orientation on the therapist, never on the cluster order. Short turns keep the diarizer's label. |
| `VoiceRecognizer` | The replay: one raw unit-length CAM++ voiceprint per phrase through its own `RecordingCutter`, the session's own voice split (`VoiceSplitter`), the voice clearing the enrolled therapist floor named therapist, every other voice patient, each phrase labeled from its voice. Hands back the `ReplayReading`. |
| `VoiceSplitter` | Splits the eligible phrase voiceprints across the encounter's own voices: minimum-variance clustering over the cosine space, each phrase assigned to the majority voice of its neighbourhood, one voice when the centroids stay too close. |
| `TwoVoiceClusterer` | The pure clustering behind the split: minimum-variance agglomeration over the voiceprints, cut at two voices, then the median smoothing of the side sequence. |

## Values (`Value/`)

Data with their own small rules, no I/O, no orchestration.

| Stage | Classes |
|---|---|
| Calibration | `DiarizationCalibration` (calibration results: split thresholds, naming floor and margin, deduced confidence) |
| Replay | `PhraseVoiceprint` (one replay phrase and its measured voice), `PhraseAttribution` (the phrase with its label and confidence, tied voiceprint) |
| Voice space | `VoiceSplit` (the encounter's centroids and assignments, single voice when they stay too close), `VoiceAssignment` (how one phrase landed: side, similarity, confidence) |
| Session correction | `TurnVoiceprintCollection` (one voiceprint per turn, aggregated from the covering phrases), `TurnSelection` (the long covered turns, and the labels their clusters imply), `VoiceCentroidPair` (the deterministic two-means split of that selection), `VoiceprintVector` (one unit-length voiceprint vector and its cosine) |
| Naming | `TherapistNamingDecision` (+ `…Kind`: which voice is the therapist, and why a session stayed unnamed), `VoiceLabel` (therapist or patient) |
| Timeline | `SpeakerTimeline` (every phrase labeled over the voiced stream, no phrase dropped), `LabelRunningTotal` (the running totals one label accumulates over a job, the majority vote's input) |
| Output | `ReplayReading` (one replay's timeline, voiceprints, split and labels), `TextAttribution` (one text job, never re-cut, with its majority speaker), `DiarizationResult` (every turn attributed plus the patient biocode) |

## Not here

`CutPhrase` (`src/Pipeline/Cut/Value`) is the audio one ASR run consumed; `SpeechTurn`
(`src/Entity`) is the persisted utterance that receives the label. The biocode belongs to
`src/Security`.
