# Tiro Scribe

[![License: PolyForm Shield](https://img.shields.io/badge/License-PolyForm_Shield-blue.svg)](LICENSE)
[![Privacy First](https://img.shields.io/badge/Privacy-First-green.svg)](https://github.com/Diwatt/tiro-scribe)
[![Expo](https://img.shields.io/badge/Expo-SDK_58-blue.svg)](https://expo.dev/)
[![React Native](https://img.shields.io/badge/React_Native-0.88-blueviolet.svg)](https://reactnative.dev/)

> **"Notes Tironiennes" for the 21st Century.**
> A free, privacy-first assistant for therapists: sessions are recorded encrypted, transcribed on-device, and the audio is destroyed once the analysis is done — so patient follow-up never puts anyone at risk. No raw audio ever leaves the device, and there is no backend.

## ⚠️ License & Usage Warning
**This software is NOT Open Source in the traditional sense.**
It is licensed under the **PolyForm Shield License 1.0.0** (see [`LICENSE`](LICENSE)).

* ✅ **Allowed:** Any use — therapists in private practice or employed, clinics, hospitals, researchers, students. Use it, study it, adapt it for your own practice.
* ❌ **Prohibited:** Providing a product that **competes** with Tiro Scribe — redistributing it under another name, or building a clinical transcription / session follow-up app from this code — even free of charge.

## 📖 The Mission
Tiro Scribe is a **free assistant for therapists**: it records clinical sessions encrypted, transcribes them entirely on-device, and supports **longitudinal patient follow-up** — transcripts, speaker-attributed turns, and voice measurements — with no cloud and no subscription.

The bottleneck it addresses is **Data Privacy**: GDPR and medical ethics make recording sessions difficult or impossible with mainstream tools, so session material often goes unused for follow-up. By keeping everything on the device — encrypted at rest, decrypted only in RAM, destroyed after analysis — Tiro Scribe makes follow-up compatible with the duty of confidentiality.

The app follows a strict **clinical neutrality** principle: it measures and tracks; it never diagnoses or interprets.

## 📍 Status (December 2026 — `dev` `516a84da`)

Working end-to-end on Android (Pixel 10a) and iOS (iPad Pro verified on 27/12):

- Onboarding, including download of every model from the catalogue (Whisper large-v3-turbo included, checksums verified)
- Encrypted recording (KEK/DEK envelope, TSV2 format), crash recovery of interrupted sessions
- Live capture: Silero VAD v6.3 during the recording, native OS speech track (iOS 26 `SpeechTranscriber`, Android 34+ SODA) kept outside `ModelCache`
- Step pipeline `vad → segmenting → asr → speaker-attribution → prosody → encounter-summary` (Whisper large-v3-turbo int8, CAM++ `campp-250f` diarization), resumable via database cursors; audio destroyed as soon as the last audio step completes
- Patient matching v2: CAM++ 250f calibrated thresholds (0.82 / 0.15 / 0.55 / 0.05), weighted cumulative L2 biocode, provisional voices waiting for confirmation
- Prosody (CREPE + Rust DSP): per-turn metrics, patient habit baseline, longitudinal voice history
- On-device LLM session summary (Gemma 4 E2B), requested on demand from the session
- Full V1 UI: pre-encounter sheet, export (PDF / text), analysis follow-up with subject confirmation, models page, voice history screen, biometric-first unlock
- Multi-track collation (`TranscriptCollator`, `EncounterCollator`) against the reference transcript, without ever rewriting it
- Offline-first catalogue and full pipeline validated in **airplane mode** on Pixel 10a
- Throttle v1 with adaptive AIMD: paces with thermal state, power saver, battery and charger
- Tooling: native fake microphone (debug builds), 6 E2E scenarios against a versioned golden reference, release-bundle proof that no dev tooling ships

Not there yet: clinical memory / RAG / embeddings (J6), coherent per-patient PII anonymization (ExecuTorch `.pte`, no ONNX), the autonomous *Métamorphose* release-build scenario pack. The release catalogue backend still has to be aligned with the `pitch/config.yaml` served on Hugging Face. Endurance measurements are still pending.

Full roadmap: [`docs/V1_ROADMAP.md`](docs/V1_ROADMAP.md) · V1 UI contract: [`docs/DESIGN.md`](docs/DESIGN.md). Task tracking: [`TODO.md`](TODO.md).

## 🛡️ Privacy by Design

- **Encrypted at rest:** audio is sealed with streaming AES-256-GCM (16 KB blocks, TSV2 format). A per-file DEK (random, generated outside any hardware boundary) is wrapped by a hardware-held KEK (iOS Keychain / AndroidKeyStore).
- **Decrypted only in RAM:** during analysis, audio is decrypted block by block behind a pull reader. It never exists in clear on disk.
- **Destroyed after analysis:** the audio file is deleted at the end of the complete analysis run — always, with no option to keep it.
- **Encrypted database:** SQLite is SQLCipher-encrypted; the key lives in an encrypted keyfile protected by password and recovery code.
- **No backend:** there is no server to transmit to. The only outbound traffic is model downloads from the catalogue, verified by sha256.

## 🤖 On-Device AI

All inference runs locally through **ExecuTorch** (`.pte` graphs with frozen input sizes), driven by `react-native-executorch`.

| Task | Model | Status |
|------|-------|--------|
| ASR (speech-to-text) | Whisper large-v3-turbo (int8 on ≥ 6 GB, int4 `8da4w` on 4 GB); Parakeet-ultra behind the `AsrEngine` contract (dev switch) | ✅ Working |
| VAD (voice activity) | Silero v6.3 | ✅ Working |
| Speaker recognition | CAM++ `campp-250f` (512-d) | ✅ Working |
| Prosody (pitch, articulation, pauses) | CREPE tiny + `tiro-dsp` (Rust) | ✅ Working |
| Session summary (LLM) | Gemma 4 E2B `8da4w` (4 GB tier TBD) | ✅ Working (on demand) |
| Embeddings (RAG) | multilingual, catalogue model TBD | 🔜 Next (J6) |
| PII anonymization (coherent per patient) | `.pte` ExecuTorch only, zero ONNX — model TBD | 🔜 Next (ExecuTorch `.pte`) |

**Patient biocode:** instead of storing a hashable speaker fingerprint, the voice vector is projected through a therapist-derived matrix (`Biocode = ProjectionMatrix × SpeakerVector`). Sessions are matched across time by cosine similarity, without ever being re-identifiable without the therapist's secret.

**Model catalogue:** models are described by a versioned catalogue (role, id, version, files, size, sha256) and hosted on Hugging Face at `Diwatt/tiro-scribe-models`. The app installs a model only through its role in the catalogue, never by file name.

## 🔄 Data Flow

```mermaid
graph TD
    A[Microphone] -->|Raw audio, in RAM only| B[SecureRecorder: AES-256-GCM chunks]
    B -->|TSV2 sealed blocks| C[Encrypted .dat on disk]
    A -->|Live PCM| L1[Silero VAD to spoken_phrases]
    A -->|Live PCM| L2[Native OS speech track to speech_track_statements]
    C -->|End of session| D[Analysis run: decrypt block by block in RAM]
    D --> E[VAD catch-up + segmenting]
    E --> F[Whisper large-v3-turbo, ExecuTorch]
    F --> G[SpeechTurns in SQLCipher database]
    G --> H[Diarization + speaker attribution]
    H --> P[Prosody: CREPE + DSP, per turn]
    P --> X[Audio destroyed]
    X --> S[LLM session summary, on demand]
    S --> K[Embedding index + FTS5, next J6]
```

## 🏗️ Architecture

### Tech Stack

- **Framework:** Expo SDK 58 (React Native 0.88, Hermes, expo-router dev-client)
- **Inference:** ExecuTorch via `react-native-executorch` — the only engine, no ONNX
- **Database:** expo-sqlite (SQLCipher build) + MikroORM v7 (kysely-expo dialect), Doctrine-style repositories
- **State:** `@legendapp/state` observables (UI side)
- **UI:** React Native Paper (Material Design 3) + Lucide icons
- **Navigation:** expo-router (file-based `app/`)
- **Localization:** typesafe-i18n (en/fr)
- **Native modules:** `secure-recorder`, `tiro-dsp` (Rust via UniFFI), `device-status`, `background-execution`
- **Tooling:** pnpm, Jest 30, Biome, ast-grep naming rules, agent-device E2E

### Pipeline Design

The analysis is **a single run** composed of steps, in canonical order: `record → vad → segmenting → asr → speaker-attribution → prosody → destroy → encounter-summary`. The audio is shredded as soon as the last audio step completes; the summary runs after it, on demand. One `QueueItem` per (encounter, step), with resumable cursors in the database. `PipelineLifecycle` is the single entry point: it reacts to announcements (recording finished, model installed, app foregrounded, retry) and performs no processing itself. Adding a pass means adding one step to the graph. Heavy models never stack: `ModelCache.freeExcept` keeps one of `asr` / `llm` / `embedding` alive at a time.

### Domain Layout

Dependency direction: `Screen → State → Service → Entity → Exception`. One class per file, explicit visibility, no utils folders — see [`AGENTS.md`](AGENTS.md) for the full conventions.

| Folder | Purpose |
|--------|---------|
| `app/` | expo-router routes (onboarding, unlock, recovery, main tabs) |
| `src/Screen/` · `src/State/` | Dumb screens + observable view models |
| `src/Service/` | Capabilities (recording, catalogue, model install, pipeline orchestration) |
| `src/Pipeline/` | Step graph, compute budget, VAD/cut/ASR steps, model loading |
| `src/Entity/` · `src/Repository/` | MikroORM entities and aggregate repositories |
| `src/Security/` | Crypto, vault, keyfile, recovery kit |
| `src/InferenceModel/` | ExecuTorch model handles and reservations |
| `modules/` | Native modules: `secure-recorder`, `tiro-dsp`, `device-status`, `background-execution` |
| `scripts/` | Dev tooling (see [`scripts/README.md`](scripts/README.md)) |
| `e2e/` | agent-device flows and golden references |

## 💻 Development

Requirements: pnpm, Node, Xcode / Android SDK. Supported OS targets: **Android 12+ (API 31)** and **iOS 26+**.

Heavy work (native builds, emulator, bundling) is serialized by a memory guard on the dev machine — **always use the pnpm wrappers, never raw `expo run:*` / `gradlew`**:

```sh
pnpm install
pnpm android:dev      # build → boot emulator → Metro (guarded, in sequence)
pnpm ios:dev          # pods → iOS build (guarded)
pnpm start            # Metro only (once an emulator is running)
```

Quality gates:

```sh
pnpm type-check       # tsc --noEmit
pnpm test             # Jest (jest-expo)
pnpm e2e              # agent-device suite, Android + iOS
pnpm naming:check     # ast-grep naming rules
pnpm proof:bundle     # proves dev tooling is absent from the release bundle
```

The Android emulator needs ~6 GB RAM configured, or the compute budget refuses ASR in a loop. Do not run two heavy tasks in parallel.

## 📚 Documentation

- [`docs/app_design_architecture.md`](docs/app_design_architecture.md) — reference architecture, single source of truth
- [`docs/V1_ROADMAP.md`](docs/V1_ROADMAP.md) — V1 roadmap, delivery status and next workstreams
- [`docs/DESIGN.md`](docs/DESIGN.md) — V1 UI contract and the remaining screens (French)
- [`TODO.md`](TODO.md) — remaining tasks, actuated decisions, active pitfalls
- [`docs/`](docs/) — plans, protocols and handoffs (bench protocol, encryption format, pipeline plans…)
- [`AGENTS.md`](AGENTS.md) — coding conventions and AI assistant workflow
