# Tiro Scribe – Reference Architecture (v1.1)

> **Updated 10/12/2026.** Single source of truth for data capture, processing, and storage.
> French pilot documents: `docs/V1_ROADMAP.md` (J4/J5/J6), `docs/LIVE_PIPELINE.md`
> (J1-J3 measurements), `docs/plan-prosodie-j5.md`, `docs/EMBEDDINGS.md` (J6),
> `docs/COOLING.md` and `docs/plan-compute-budget.md` (Throttle).

---

## 1. Project philosophy

- **Never substitute for the therapist:** the app supports the clinician; it does not
  replace human judgment. We do **psychiatric computation** — measurable, algorithmic
  outputs from transcript and prosody — not “human” interpretation. Sentiment as a
  product goal is out of scope.
- **Local-first / privacy-by-design:** no audio, transcript, metric, summary, or vector
  ever leaves the device. There is **no server** in the V1 data path.
- **Measurement, not diagnosis:** the app produces objective markers and deviations from
  the patient’s own baseline. Clinical interpretation stays with the therapist.
- **Traceability:** every processing result is signed with algorithm/model metadata
  (`modelName`, `modelVersion`, prompt/algorithm version).

---

## 2. Audio specifications (the sensor)

Clinical high-fidelity (medical grade), not telecommunication comfort.

**Hardware (AudioConfig)**

| Platform | Setting |
|---|---|
| Sample rate | 16 000 Hz (voice / Whisper ASR standard) |
| Format | PCM 16-bit mono |
| Android | `AudioSource.UNPROCESSED` (no AGC, noise suppression, echo cancellation) |
| iOS | `.measurement` (no automatic signal processing / gain) |

**Capture (live dual stream)**

On each PCM buffer, two virtual paths:

- **Measurement stream:** plaintext buffer handed to `LivePcmPump`, then to
  `LivePhraseCutter` (Silero VAD → `spoken_phrases`) and `LiveSpeechTrackWriter`
  (OS speech engine → `speech_track_statements`). The OS engine runs **outside
  `ModelCache`** and never stacks with ASR or the LLM.
- **Encrypted stream:** the same buffer is sealed in ~16 KB AES-256-GCM blocks and
  written to disk. The live consumers never delay or block the encrypted write; a
  missed range is marked as a gap and replayed offline.

**Deferred processing**

After the session, the pipeline reads the encrypted file through
`openDecryptedStream` → `readNext()`; plaintext exists only in RAM. The canonical
post-session order is in § 6.4.

**Status:** ✅ **Done** – 16 kHz mono, encrypted capture, live PCM pump, Silero VAD live,
OS speech track live (iOS 26 / Android 34+ matrix). 🚧 **WIP** – offline replay of a
partial live card, long-session endurance.

---

## 3. Security & encryption (the vault)

- **Format:** `.dat` files, sequential streaming, wire format **TSV2** (v2).
- **Key envelope (DekEnvelope):** the hardware-held **KEK** (iOS Keychain with
  `kSecAttrAccessibleAfterFirstUnlock`; AndroidKeyStore with
  `setUserAuthenticationRequired(false)` — no biometric gate on the key) wraps only the
  per-file **DEK** (32 random bytes, generated outside any hardware boundary); the audio
  payload itself is sealed in software with the DEK, so no audio-sized transfer ever
  crosses the secure hardware.
- **File layout (SealedAudioBlock):** header
  `[4B magic "TSV2"][1B format version][16B file uuid][4B size][12B IV][wrapped DEK + 16B GCM tag]`
  (wrapped-key AAD = magic ‖ version ‖ uuid), then a sequence of sealed audio blocks
  `[4B size BE][12B IV][ciphertext + 16B GCM tag]` (size covers IV + data + tag).
- **AAD per block:** `uuid ‖ block index u32 BE ‖ isLast u8`, recomputed by the reader
  from the geometry and never stored — reordering, truncation and tampering fail the tag.
- **Terminator & recovery:** the audio ends with an empty sealed block carrying
  `isLast=true`; a file that ends unflagged (crash before close) is reported by the
  reader as `recovery: "interrupted"`.
- **Write:** `EncryptionStream` buffers plaintext in RAM up to **16 KB** — one sealed
  block per 16 KB of audio (this is also the on-disk block size).
- **Decryption:** `StreamDecryptionManager` (Android/iOS), block-by-block in RAM behind
  the `DecryptedStreamReader` pull handle; no full-file accumulation.
- **Audio destruction:** `AudioDestroyer` deletes the encrypted recording definitively
  **after `ProsodyStep`**, before the LLM steps. It is the last step that needs the audio.
- **Database:** SQLCipher encrypts the whole SQLite file — transcripts, metrics, summaries,
  vectors and FTS5 indexes included. The RAM-held key is applied as the first statement of
  the connection (`PRAGMA key`), then probed with `PRAGMA schema_version`.
- **Logs:** no PII, no timestamps added by callers, no keys/IVs/tokens. Only state and
  identifiers.

**Status:** ✅ **Done** – EncryptionStream, DekEnvelope, SealedAudioBlock (TSV2),
StreamDecryptionManager + `DecryptedStreamReader` pull handle (iOS/Kotlin, isomorphic);
SQLCipher on SQLite; native `destroy(path)` + `AudioDestroyer`. 🚧 **WIP** – the
`AudioDestroyer` trigger must move to fire right after `ProsodyStep` instead of waiting for
every queue item to complete.

---

## 4. Data schema (entities)

**Time (golden rule)**

- **Unit:** integer **milliseconds** for durations and timestamps (`SpeechTurn.startTime` /
  `endTime`, `VoiceFrame.startTime` / `duration`, `Encounter.totalDuration`).
- **Reference:** relative to session start (`startTime = 0`).

**Core entities**

| Entity | Role |
|---|---|
| **Encounter** | Session metadata, encrypted audio paths, `isIncognito`, therapist, duration (ms), language tag. |
| **Transcription** | One per encounter; holds `speechTurns: SpeechTurn[]`, `modelName`, `modelVersion`. |
| **ProsodyMetrics** | Physical metrics. Current shape is one per encounter with `voiceFrames`; **J5 target is one row per turn/segment** (keyed by speech turn) so aggregates can be recomputed after a manual speaker correction without audio. |
| **SpeechTrackStatement** | One finalized statement of one native speech track, persisted while the capture runs: `sourceId`, `mode`, `originMs`, bounds, text, word timings. Read back by `TrackStatementReader`. |
| **Patient** | Per-encounter participant; `biocode`; legacy `serverPatientUuid` field (no server in V1); no names. |
| **QueueItem** | Per (encounter, step) job; cursors and status for resumable processing. |
| **TranscriptChunk** (J6, planned) | Speaker-homogeneous text chunk + float32 embedding + model metadata, cascade-deleted with the encounter. |
| **EncounterSummary** (J6, planned) | Structured Map-Reduce summary per block/session, with citations. |

**Atomic types**

| Class | Properties | Description |
|---|---|---|
| **SpeechTurn** | `id`, `startTime`, `endTime`, `text`, `speakerLabel`, `confidence`, `languageTag`, `speakerConfidence`, `segmentIndex`; J4 adds optional `speakerPurity`, `speakerReliability`, `wardMargin` | One speech unit (raw ASR). `speakerLabel` stays `unattributed` until diarization; `speakerConfidence` (0–1) is the attribution reliability. |
| **VoiceFrame** | `startTime`, `duration`, `pitch`, `energy`, `spectralTilt`, `periodicity`, `segmentId?` | One physical measurement frame (legacy aggregate shape; J5 moves to per-turn metrics). |

**Collation**

Every native track is compared against the reference transcript (Whisper) by
`TranscriptCollator`; tracks never rewrite the text. `EncounterCollator` computes the
collation and the J4 delta **on demand** from the attributed turns +
`speech_track_statements`. There is **no `StepKey.Collation` and no redundant table**.

**Persistence layer (MikroORM)**

- **ORM:** MikroORM v7 (Doctrine-style: Data Mapper, Unit of Work, Identity Map) on top of
  Expo SQLite via the kysely-expo dialect.
- **Entities:** declared with `defineEntity` (schema-first); the rich domain classes
  `export class X extends XSchema.class` keep getters/setters and apply defaults in their
  constructor. `Dayjs` fields map to ISO strings through `DayjsType`.
- **Bootstrap:** `Database.initialize({ entities: ENTITY_CLASSES })` at app start, followed
  by additive schema sync (`orm.schema.update()`) for new tables.
- **Versioned migrations:** any change to an **existing** table goes through
  `SchemaMigrator` (`src/Database/`): the applied version lives in `PRAGMA user_version`;
  one idempotent class per migration implements `SchemaMigration`; each migration runs in
  one transaction that also bumps `user_version`. Migration 1 =
  `PrePipelineQueueItemsPurge` (see `docs/plan-pipeline-live-differe.md` § 7.1).
- **Encryption:** SQLCipher via the expo-sqlite config plugin. The key is random, never
  persisted in clear: the keyfile carries it encrypted under a password-derived key and a
  recovery-code-derived key (PBKDF2-SHA256, `DatabaseKeyfile`, cf.
  `docs/AUTH_GATED_BOOT.md`). Build invariants (cipher active, FTS5 present) are verified
  on dev startups only.
- **Access:** `Database.getEntityManager().getRepository(X)`; one repository per aggregate
  root in `src/Repository/`; `AbstractRepository` provides `persist` (upsert), `exists`,
  `delete`.
- **FTS5 stays a build requirement:** the J6 hybrid lexical + dense search needs it, and
  `SqlCipherConnection.verifyBuild` probes it on dev startups.

---

## 5. Operating modes

**V1 ships the Standard mode only.** Incognito is out of V1.

| Guarantee | V1 (Standard) |
|---|---|
| **Audio** | 100% local, encrypted, destroyed after prosody. |
| **Transcription / metrics / summaries** | 100% local, SQLCipher. |
| **Search** | Dense (local embeddings) + FTS5, both on encrypted data. |
| **Network** | Model downloads and catalogue only. No session data. |
| **Backup** | Local only; DB and key excluded from iCloud/Android backups. |

**Incognito (out of V1):** zero-trace mode, aggressive redaction, no persistence of
session artefacts. The `Encounter.isIncognito` flag exists; the full flow is not designed
for V1.

---

## 6. Inference & processing

### 6.1 Single runtime

**100% `react-native-executorch` (RNE) 1.0.0.** No LiteRT-LM, llama.cpp, ONNX Runtime;
no Vulkan in 0.11.x. ExecuTorch is the only engine we load.

Exception: the OS speech engine (`SpeechTranscriber` on iOS 26, `SpeechRecognizer`
on-device / SODA on Android 34+) is a **system service**, not a runtime we ship. It runs
outside `ModelCache`, is never counted in `freeExcept`, and never stacks with ASR or LLM.

### 6.2 Capabilities and RAM tiers

Capabilities are **generic**: `vad`, `pitch`, `speaker_id`, `asr`, `llm`, `embedding`.
Never a model name (`whisper`, `gemma`) in application code: the catalogue serves the
model that fits the phone’s hardware tier.

| Tier | `asr` | `llm` | `pitch` / `embedding` |
|---|---|---|---|
| **≥ 6–8 GB RAM** (Pixel 10a, iPhone 13 Pro / 15+) | `whisper-large-v3-turbo`, `int8` or `int4` `8da4w` | **Gemma 4 E2B** — XNNPACK `8da4w` (Android), MLX `int4` (iOS); avoid Vulkan. | Same precision on both tiers. |
| **4 GB RAM** (floor: iPhone SE 3 / Android 4 GB) | `whisper-large-v3-turbo` **`int4` `8da4w`** (~500–700 MB), not `whisper-small` int8 (WER drop in spontaneous French). | **No Gemma 4 E2B.** PLE-free model in RNE: **Qwen 3 1.7B `int4`**, fallback **LFM 2.5 1.2B**. Gemma 3 1B is not in the RNE 1.0.0 catalogue (custom export required). Only if the quality / zero-false-flip gate passes; otherwise graceful degradation (J4 disabled, strict factual summaries). | Same precision on both tiers. |

**4 GB tier:** ~2.0–2.3 GB actually usable before `jetsam` (iOS) / `lmkd` (Android);
that ceiling, not the advertised RAM, decides the tier.

**Gemma 4 E2B constraint:** ~2.8 B PLE tables (~2.4–3.0 GB) and a **512-token prefill
limit** on most community exports. For 2 000–3 000-token prompts inside a 4 096 context,
plan our own `.pte` if needed: TorchAO `8da4w` + `emb4` (Android), MLX `int4` (iOS).

**Android acceleration:** no universal Core ML / ANE equivalent. QNN is Snapdragon-only;
Vulkan is fragile on an autoregressive decoder. The realistic target is **CPU XNNPACK +
Arm KleidiAI + `int4` (`8da4w`)**, compensated by Silero VAD segmentation and deferred
background execution. Do not promise a generic NPU.

### 6.3 No RAM stacking

`ModelCache.freeExcept` and `Reserver` decide which model lives. Heavy models
(`asr`, `llm`) **never coexist**. One job holds one complete Throttle reservation; J4
and J6-summary share the same LLM reservation to avoid a reload.

### 6.4 Canonical post-session pipeline

| # | Step | Mode | Output |
|---|---|---|---|
| 1 | **Capture live** (`record`) | live | encrypted audio + `spoken_phrases` + `speech_track_statements` (OS STT outside `ModelCache`) |
| 2 | `vad` (catch-up) → `segmenting` | deferred / paced | completed card + ASR windows |
| 3 | `asr` | `asr` alone | `Transcription.speechTurns`, then release |
| 4 | Diarization + `speaker-attribution` | `speaker_id` | therapist/patient labels, confidence, patient fingerprint (`PatientMatcher`) |
| 5 | `prosody` (J5) | `pitch` + DSP | `ProsodyMetrics` **per turn/segment** |
| 6 | **`AudioDestroyer`** (actor, not a `StepKey`) | — | encrypted audio destroyed |
| 7 | ~~`speaker-arbitration` (J4)~~ **supprimé** | — | — | arbitrage LLM retiré : passe hybride CAM++ dans `speaker-attribution` (90,1 % sur `podcast_16k`) |
| 8 | `encounter-summary` (J6) | `llm` reused | structured Map-Reduce summary, persisted |
| 9 | `embedding-index` (J6) | `embedding` | chunks + vectors in SQLCipher |

Audio destruction is the **last step that needs the audio**, not the last step of the
graph. No step after it may read the PCM.

### 6.5 Models

| Capability | Model | Notes |
|---|---|---|
| `vad` | Silero v5 | 16 kHz, live + offline replay |
| `speaker_id` | CAM++ (512-d) | fbank 80 native front-end, mean-norm per band |
| `asr` | Whisper large-v3-turbo (défaut) ; Parakeet-ultra int8 (variante) | Whisper int8 8da8w-v2 (≥ 6 GB), int4 8da4w (4 GB) ; Parakeet-ultra 8da8w, fenêtre 27,5 s |
| `pitch` | CREPE tiny | frozen `[1,1024]`, 360 bins |
| `llm` | Gemma 4 E2B / Qwen 3 1.7B / LFM 2.5 1.2B | tier-dependent; imperative `createLLMRunner` |
| `embedding` | TBD (J6) | multilingual, 100–200 MB target, recall@k gate |

**Language-aware ASR:** the language is **always imposed** — therapist default, per-
encounter override. No free detection (it disqualified Parakeet). `AsrEngine.transcribe`
takes a mandatory language; unsupported language → `AsrException`.

**Exception Parakeet-ultra:** `asr-parakeet-ultra-int8` (`moondream/parakeet-ultra`,
dérivé de `nvidia/parakeet-tdt-0.6b-v3`, CC-BY-4.0) revient comme variante
sélectionnable (`EXPO_PUBLIC_ASR_ENGINE=parakeet-ultra` ou DevConsole), distincte de
`parakeet-tdt-0.6b-v3` retiré le 22/11. Mel 128 NeMo variante A, fenêtre 27,5 s + 500 ms
de queue dans l'enveloppe 28 s, timestamps TDT 80 ms, tours sur pause ≥ 500 ms ou `. ? !`.
Whisper reste le défaut et le repli tant que la validation terrain n'est pas acquise.

**Segmentation (rules v3):** cuts only in VAD silences (gap > 500 ms); 200 ms margin
around each voiced run; short silences (≤ 500 ms) kept; **no speech is dropped**;
run ≤ 30 s (the active ASR’s fixed input, `Asr.MAX_AUDIO_MS`); a run > 30 s is cut at the
minimum-energy point of its last 5 s; a run < 5 s is attached to the next (or previous)
run. Thresholds live in `AudioCutterPolicy`; the zero-loss invariant is tested in
`tests/Pipeline/AudioCutterZeroLoss.test.ts`.

**Streaming:** pull-iterative decryption (`openDecryptedStream` → `readNext()` /
`close()`); live capture goes through `LivePcmPump` → `LivePhraseCutter` +
`LiveSpeechTrackWriter`. The live consumers never block the encrypted write.

**Status:** ✅ ExecuTorch single runtime; Whisper turbo; CAM++; Silero; CREPE; live
capture and collation. 🚧 WIP – LLM steps (J4/J6), prosody runner (J5), Android/iOS
endurance.

---

## 7. Acoustic markers and computational psychiatry (J5)

**Scope:** objective physical measurements presented to therapists. The app computes and
aggregates **on-device**; there is no server. Implementation is J5
(`docs/plan-prosodie-j5.md`).

### 7.1 Neutrality

The system does **not** diagnose. It provides **acoustic and temporal markers** and
**deviations from the patient’s own baseline** (Δ). It does not infer “this pattern ⇒
MDD” or “this value ⇒ anxiety”.

### 7.2 Three marker families

**A. Melody / pitch (CREPE)**

- Median F0, dispersion in **semitones** (IQR / standard deviation, sex-independent),
  melodic range (p5–p95), intra-turn stability.

**B. Rhythm & latency (Silero VAD + word timings)**

- Response latency (end of therapist turn → start of patient turn), articulation rate
  (words/s excluding pauses), intra-turn pause frequency and median duration,
  patient/therapist speech ratio, overlaps.

**C. Dynamics & voice quality (light DSP, no ML model)**

- RMS intensity variability in dB, voiced/unvoiced ratio. Jitter/shimmer/HNR are a later
  extension: they need cycle-to-cycle raw audio and must be computed **before audio
  destruction**.

### 7.3 Data invariant

`ProsodyMetrics` is computed **before `AudioDestroyer`** and persisted **per
turn/segment**. A manual speaker correction in the UI recalculates the prosody tab from
the persisted per-turn metrics — no audio needed.

### 7.4 Feasibility with the current schema

| Marker | Required data | Current status |
|---|---|---|
| Articulation rate | SpeechTurn timings + transcript | ✅ derivable |
| Response latency | SpeechTurn timings | ✅ derivable |
| Pause-to-speech ratio | VAD / SpeechTurn timings | ✅ derivable |
| F0 median / dispersion / range | CREPE per-frame pitch | ✅ on-device (J5) |
| Spectral tilt | DSP per frame | ✅ on-device (J5) |
| Jitter / shimmer | Raw audio, cycle-to-cycle | ❌ not from frame series — on-device DSP only, before destruction |
| Formants / VSA | Raw audio spectral analysis | ❌ never leaves device — on-device DSP only |
| HNR | Raw audio / `periodicity` proxy | ⚠️ proxy from frame periodicity |

### 7.5 Evidence and limits

Meta-analyses show speech acoustics correlate with psychiatric conditions **at group
level**; pitch and loudness effects are moderate to large in MDD. Longitudinal change is
supported (speech rate, response latency). There is **no one-to-one mapping** from a
single metric to a diagnosis. The app therefore offers neutral markers and deviations
from baseline, never labels.

**Status:** 🚧 J5 not started in code; CREPE runner exists, no `prosody` step runner yet.

---

## 8. AI / agent rules (summary)

- **Time:** integer milliseconds for durations/timestamps.
- **Audio:** assume UNPROCESSED/RAW; no AGC, filters, or noise reduction.
- **Runtime:** ExecuTorch only; no second ML runtime.
- **Capabilities:** generic names in code and catalogue; model names only in config.
- **Data:** no PII in logs; no session data outside SQLCipher; no server.
- **Documentation:** this file is the reference; French pilots hold roadmap and measurements.

---

## 9. Roadmap & implementation status

V1 order: **J4** (LLM runtime + speaker arbitration) → **J5** (prosody) → **J6**
(clinical memory, RAG, summaries) → transverse (iOS, UI, endurance). Details:
`docs/V1_ROADMAP.md`.

| Area | Status | Notes |
|---|---|---|
| AudioConfig 16 kHz raw | ✅ Done | iOS/Android |
| AES-256-GCM chunked encryption | ✅ Done | EncryptionStream, StreamDecryptionManager |
| Live capture (PCM pump, VAD, OS STT) | ✅ Done | Pixel 10a; iOS matrix J3.1 |
| Collation multi-track | ✅ Done | `TranscriptCollator`, `EncounterCollator`, `speech_track_statements` |
| Diarization + speaker attribution | ✅ Done | `SpeakerAttributionStep`, CAM++, bimodal enrollment |
| Entities (Encounter, Transcription, ProsodyMetrics, Patient, QueueItem, SpeechTrackStatement) | ✅ Done | SpeechTurn, VoiceFrame, DetectedSpeakerProfile |
| SQLCipher database + versioned migrations | ✅ Done | MikroORM 7 / kysely-expo |
| Throttle v1 (thermal, battery, duty cycle) | ✅ Done | `docs/COOLING.md` |
| AudioDestroyer pipeline trigger | 🚧 WIP | native `destroy` + actor exist; trigger must move after prosody |
| Prosody J5 (per-turn metrics) | ❌ Not started | CREPE exported; no runner |
| LLM J4 (runtime, arbitration) | ❌ Not started | RNE 1.0.0 imperative API |
| J6 summaries + embeddings + FTS5 | ❌ Not started | design in `docs/EMBEDDINGS.md` |
| Background processing (Android/iOS) | 🚧 WIP | M3 |
| iOS end-to-end on physical device | 🚧 WIP | M1/M3 |
| HighResTranscription / segment checkpointing | ❌ Not started | open decision |

### Known risks

- **iOS / Android ASR divergence:** same `.pte`, same windows, different text (13.2% vs
  10.7% WER on the extract). Likely different ExecuTorch/XNNPACK builds; measure on a
  physical iPhone before concluding.
- **Memory instrumentation:** native RSS per program still to be instrumented for long
  sessions.
- **4 GB tier:** Whisper int4, LLM tier and `jetsam`/`lmkd` limits must be measured on
  iPhone SE 3 and a 4 GB Android device.
- **No universal Android NPU:** do not build product promises on QNN or Vulkan.

---

## 10. Company & product context (Tiro)

- **Vision:** “Verify, don’t trust” — a digital institution, not a classic SaaS.
- **Mission:** the best clinical observation tool for therapists, with a privacy-by-design
  local architecture.
- **Legal:** SCIC (cooperative); anti-acquisition lock; multi-stakeholder governance.
- **Business:** the app is **free**. Only a recurring cost may justify a paid feature.
  No server, no subscription in the V1 path.
- **Data:** nothing leaves the device; no cloud dataset, no anonymized upload.

**Launch roadmap:** alpha science (committee, regulatory review) → SCIC creation →
commercial launch, after V1 validation.

---

**External:** [Spreadsheet link](https://docs.google.com/spreadsheets/d/1eOSiy02ZCEH_fV4tQDywnhucfRn-o37jRnk4xZGJwVo/edit?gid=0#gid=0)
