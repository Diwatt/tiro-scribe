# Diarize

Second pipeline pass: replays the encrypted recording, measures one voiceprint per phrase,
splits the encounter across its own voices, names them against the enrolled therapist and
attributes every dated text job. Doubt never names a therapist.

## Actors

In call order.

| File | Role |
|---|---|
| `EncounterDiarizerFactory` | Wires the reserved models of a granted job into an `EncounterDiarizer`: the vad capability drives a `RecordingCutter` with the diarization policy, the `VoiceRecognizer` embeds every phrase and names the session's voices, the diarizer attributes the text jobs. The models come from the job's reservation, never a second load. |
| `EncounterDiarizer` | Attributes each dated text job to the therapist or the patient: the majority speaker of its interval, a diluted confidence for a job straddling two speakers, every job patient when the replay measured no voice. The patient centroid leaves the session only as the encrypted biocode the encounter carries forward. |
| `VoiceRecognizer` | The replay: one raw unit-length CAM++ voiceprint per phrase through its own `RecordingCutter`, the session's own voice split (`VoiceSplitter`), the voice clearing the enrolled therapist floor named therapist, every other voice patient, each phrase labeled from its voice. Hands back the `SpeakerReplay`. |
| `VoiceSplitter` | Splits the eligible phrase voiceprints across the encounter's own voices: Ward clustering over the cosine space, each phrase assigned to the majority voice of its neighbourhood, one voice when the centroids stay too close. |
| `WardVoiceClusterer` | The pure clustering behind the split: Ward's minimum-variance agglomeration over the voiceprints, cut at two voices, then the median smoothing of the side sequence. |

## Values (`Value/`)

Data with their own small rules, no I/O, no orchestration.

| Stage | Classes |
|---|---|
| Policy | `DiarizationPolicy` (calibration results: split thresholds, naming floor and margin, deduced confidence) |
| Replay | `PhraseVoiceprint` (one replay phrase and its measured voice), `SpeakerLabeledPhrase` (the phrase with its label and confidence, tied voiceprint) |
| Voice space | `VoiceSplit` (the encounter's centroids and assignments, single voice when they stay too close), `VoiceAssignment` (how one phrase landed: side, similarity, confidence) |
| Naming | `TherapistNamingDecision` (+ `…Kind`: which voice is the therapist, and why a session stayed unnamed), `VoiceLabel` (therapist or patient) |
| Timeline | `SpeakerTimeline` (every phrase labeled over the voiced stream, no phrase dropped), `SpeakerOverlap` (one job's overlap with one label, the majority vote input) |
| Output | `SpeakerReplay` (one replay's timeline, voiceprints, split and labels), `SpeakerLabeledText` (one text job, never re-cut, with its majority speaker), `DiarizationResult` (every turn attributed plus the patient biocode) |

## Not here

`CutPhrase` (`src/Pipeline/Cut/Value`) is the audio one ASR run consumed; `SpeechTurn`
(`src/Entity`) is the persisted utterance that receives the label. The biocode belongs to
`src/Security`.
