# Tiro Scribe – Reference Architecture (v1.0)

Single source of truth for data capture, processing, and storage. Refer to `@archi_doc.md` before suggesting architectural changes.

---

## 1. Project philosophy

- **Never substitute for the therapist:** The app supports the clinician; it does not replace human judgment. We do **psychiatric computation** (measurable, algorithmic outputs from transcript and prosody), not “human” interpretation (e.g. sentiment as a product goal is out of scope—that’s marketing, not clinical support).
- **Local-first / Privacy-by-design:** No raw audio stream ever leaves the user's device.
- **Passive sensing (atomic metrics):** The app is a measurement tool; all statistical or clinical interpretations (averages, scores, trends) are computed server-side.
- **Traceability:** Every processing result is signed with algorithm/model metadata (`modelName`, `modelVersion`).

---

## 2. Audio specifications (the sensor)

Clinical high-fidelity (medical grade), not telecommunication comfort.

**Hardware (AudioConfig)**

| Platform | Setting |
|----------|--------|
| Sample rate | 16 000 Hz (voice / Whisper ASR standard) |
| Format | PCM 16-bit mono |
| Android | `AudioSource.UNPROCESSED` (no AGC, noise suppression, echo cancellation) |
| iOS | `.measurement` (no automatic signal processing / gain) |

**Processing pipeline (dual stream)**  
On each PCM buffer, two virtual paths:

- **DSP stream (measurement):** Instantaneous physical metrics (pitch, energy, voicing confidence).
- **ASR stream (transcription):** Buffer accumulation for local Whisper inference → text + timestamps.

**Status:** ✅ **Done** – `AudioConfig` (iOS/Android) 16 kHz mono; pipeline split is design. 🚧 **WIP** – DSP/ASR orchestration in TS.

---

## 3. Security & encryption (the vault)

- **Format:** `.dat` files, sequential streaming, wire format **TSV2** (v2).
- **Key envelope (DekEnvelope):** the hardware-held **KEK** (iOS Keychain with `kSecAttrAccessibleAfterFirstUnlock` ; AndroidKeyStore with `setUserAuthenticationRequired(false)` — no biometric gate on the key) wraps only the per-file **DEK** (32 random bytes, generated outside any hardware boundary); the audio payload itself is sealed in software with the DEK, so no audio-sized transfer ever crosses the secure hardware.
- **File layout (SealedAudioBlock):** header `[4B magic "TSV2"][1B format version][16B file uuid][4B size][12B IV][wrapped DEK + 16B GCM tag]` (wrapped-key AAD = magic ‖ version ‖ uuid), then a sequence of sealed audio blocks `[4B size BE][12B IV][ciphertext + 16B GCM tag]` (size covers IV + data + tag).
- **AAD per block:** `uuid ‖ block index u32 BE ‖ isLast u8`, recomputed by the reader from the geometry and never stored — reordering, truncation and tampering fail the tag.
- **Terminator & recovery:** the audio ends with an empty sealed block carrying `isLast=true`; a file that ends unflagged (crash before close) is reported by the reader as `recovery: "interrupted"`.
- **Write:** `EncryptionStream` buffers plaintext in RAM up to **16 KB** — one sealed block per 16 KB of audio (this is also the on-disk block size).
- **Decryption:** `StreamDecryptionManager` (Android/iOS), block-by-block in RAM behind the `DecryptedStreamReader` pull handle; no full-file accumulation.

**Status:** ✅ **Done** – EncryptionStream, DekEnvelope, SealedAudioBlock (TSV2), StreamDecryptionManager + `DecryptedStreamReader` pull handle (iOS/Kotlin, isomorphic); JS `DecryptedStreamReader` reader.

---

## 4. Data schema (entities)

**Time (golden rule)**  
- **Unit:** Integer **milliseconds** for durations and timestamps (SpeechTurn.startTime/endTime, VoiceFrame.startTime/duration, Encounter.totalDuration).  
- **Reference:** Relative to session start (`startTime = 0`).

**Core entities**

| Entity | Role |
|--------|------|
| **Encounter** | Session metadata, encrypted audio paths, `isIncognito`, therapist, duration (ms). |
| **Transcription** | One per encounter; holds `speechTurns: SpeechTurn[]`, `modelName`, `modelVersion`. |
| **ProsodyMetrics** | One per encounter; holds `voiceFrames: VoiceFrame[]`, `modelName`, `modelVersion`. Used everywhere for analysis. |
| **Patient** | Per-encounter participant; `biocode`, `serverPatientUuid`; no names. |
| **QueueItem** | Per-file job; `filePath`, `processingOffset` (bytes) for resumable processing. |

**Atomic types**

| Class | Properties | Description |
|-------|------------|-------------|
| **SpeechTurn** | `id`, `startTime`, `endTime`, `text`, `speakerLabel`, `confidence`, `speakerConfidence` | One speech unit (raw ASR). `speakerLabel` stays `unattributed` until diarization; `speakerConfidence` (0–1) = attribution reliability (1 = one measured voice span; diluted when the unit straddles speakers or its label was deduced). |
| **VoiceFrame** | `startTime`, `duration`, `pitch`, `energy`, `spectralTilt`, `periodicity`, `segmentId?` | One physical measurement frame. |

**Naming:** Use **SpeechTurn** (not Utterance/Segment/Sentence), **VoiceFrame** (not DataPoint/ProsodyPoint), **Redaction** (not AnonymizedEntity). Property names match contained types (`speechTurns`, `voiceFrames`).

**Note:** `jitter` and `shimmer` are **not** stored, and are **not derivable server-side** from VoiceFrame time-series — they measure cycle-to-cycle variation at a glottal-cycle scale (a few ms) while a VoiceFrame holds one value per ~10 ms (full table in §7.3). `speakingRate`/articulation rate IS derivable server-side from SpeechTurn timings + transcript. Prosody metrics (VoiceFrame time-series) are the canonical input for server-side analysis everywhere.

**Status:** ✅ **Done** – Encounter, Transcription, ProsodyMetrics, Patient, QueueItem, SpeechTurn, VoiceFrame, DetectedSpeakerProfile in Type.ts; `processingOffset` on QueueItem.

**Persistence layer (MikroORM)**

- **ORM:** MikroORM v7 (Doctrine-style: Data Mapper, Unit of Work, Identity Map) on top of Expo SQLite via the kysely-expo dialect.
- **Entities:** declared with `defineEntity` (schema-first); the rich domain classes `export class X extends XSchema.class` keep getters/setters and apply all defaults in their constructor. `Dayjs` fields map to ISO strings through `DayjsType`.
- **Bootstrap:** `Database.initialize({ entities: ENTITY_CLASSES })` at app start (`app/index.tsx`), followed by additive schema sync (`orm.schema.update()` — no destructive migration).
- **Versioned schema migrations:** data-dependent changes the additive sync cannot express on a
  populated database (purges, backfills) run **before** it, through `SchemaMigrator`
  (`src/Database/`): the applied schema version lives in `PRAGMA user_version`; one idempotent
  class per migration implements `SchemaMigration` (`version`, `description`, `run`); the runner
  applies every migration above the stored version, each inside one transaction that also bumps
  `user_version` (a killed boot keeps either both or neither), and replays nothing on an up-to-date
  database. The MikroORM Migrator is deliberately not used (`@mikro-orm/migrations` not installed;
  it expects migration files shipped in the bundle). Migration 1 = `PrePipelineQueueItemsPurge`
  (pre-step-pipeline `queue_items` rows purged, never converted — the per-step unique index would
  collide otherwise; see docs/plan-pipeline-live-differe.md § 7.1).
- **Encryption:** the SQLite file is SQLCipher-encrypted (expo-sqlite SQLCipher build). The RAM-held key is applied as the **very first statement** of the connection (`PRAGMA key`, `SqlCipherConnection`), then probed with `PRAGMA schema_version` so a wrong key fails with SQLITE_NOTADB instead of surfacing later inside the ORM bootstrap. The key is random and never persisted in clear: the keyfile carries it encrypted under a password-derived key and under a recovery-code-derived key (PBKDF2-SHA256, `DatabaseKeyfile`, cf. docs/AUTH_GATED_BOOT.md). Build invariants (cipher active, FTS5 present) are verified on dev startups only.
- **Durability diagnostics:** `DatabaseSurvivalProbe` writes a marker row through a raw SQLCipher connection at onboarding and logs marker + therapist counts at every unlock; the kysely-expo write path (persist / transactional / rollback / write-error) is covered by durability tests against a real SQLite. **Device force-stop validation: PASSED (10/11/2026)** — fresh vault on the Pixel 8 emulator (SQLCipher build): nbMarkers 1 → 2 → 3 across two force-stops, nbTherapists = 1 constant.
- **Access:** `Database.getEntityManager().getRepository(X)` — custom repositories are inferred automatically when the entity declares one.
- **Repositories (`src/Repository/`):** one per aggregate root (Therapist, Encounter, QueueItem, DownloadQueue); base `AbstractRepository` provides `persist` (upsert semantics), `exists` and `delete`. Entities without a custom repository use `em.upsert()` directly.
- **Removed:** the legacy homegrown micro-ORM (`src/Decorator/`, Registry/Criteria/QueryBuilder/Collection) and the legacy FTS5 entity layer. **FTS5 itself stays a build requirement:** the planned hybrid lexical+dense search (docs/EMBEDDINGS.md) needs it, and `SqlCipherConnection.verifyBuild` probes it on dev startups — do not confuse the removed legacy layer with dropping FTS5.

---

## 5. Operating modes: Standard vs Incognito

| Feature | Standard (Clinical) | Incognito (Bunker) |
|--------|----------------------|---------------------|
| **Philosophy** | Security & science | Zero trace |
| **Audio** | 100% local (VAD, prosody, ASR). Only server option: advanced anonymization on transcript (non-incognito). | 100% local (edge AI); nothing leaves device |
| **Anonymization** | Smart (NER); mask identities, keep context | Aggressive (NER + POS); mask all proper nouns |
| **Cloud storage** | Anonymized readable JSON | Encrypted blob; only user key can decrypt |
| **Local DB** | Smart cache for search/offline | Single source of truth; only place data is readable |
| **Search (FTS)** | On anonymized text | On redacted “gapped” text |
| **Prosody** | Prosody metrics used everywhere for analysis (pitch, timing, spectral tilt; anonymous — jitter/shimmer are NOT derivable from them, see §7.3) | Same; voice signature projected (hash) |
| **Discourse** | Psychiatric computation (themes, syntax, structure); no sentiment/substitution for therapist | Same scope; limited payload in Incognito |
| **Backup** | Full restore from cloud | Hard; lose key/device → data lost (unless blob backup) |

**Incognito UX:** Toggle on recording screen: default “Research” (🧬), alternate “Incognito” (🔒). Visual feedback (e.g. dark theme) when Incognito is on.  
**Incognito flow:** On device: transcribe → encrypt (AES-256, key from therapist password) → destroy raw audio. Cloud receives only opaque blob; server is blind.  
**Status:** ✅ **Done** – `Encounter.isIncognito`; UX and full flow 🚧 **WIP**.

---

## 6. Native module & processing pattern

**Global:** “Store now, process later” – light live recording → deferred AI on charger.  
**Stack:** Expo modules (Kotlin/Swift), React Native. On-device inference: **one engine at a time — ExecuTorch** (P2 verdict 28/10/2026 — active maintenance, XNNPACK/CoreML/MLX backends; `react-native-executorch` 0.10.7). **ONNX InferenceModelRegistry has been removed from the app** (no import, no dependency in `package.json`); ExecuTorch is the single engine. The P2 benchmark (ORT vs ExecuTorch: cosine 1.000000 on device, same weights/inputs) remains the interchangeability proof that preceded the removal — it was never a runtime fallback, and no automatic switchover exists.

**Sensor implementation:** The `secure-recorder` native module implements this section (capture format, encryption, decryption, limits). The contract is declared here and in the module README (`Reference architecture (mandatory for AI)`); changes to format or limits must keep both aligned.

**Double buffering (I/O & bridge)**  
- **Record (EncryptionStream):** Accumulate raw audio in RAM up to 16 KB → encrypt (AES-GCM) and write when buffer full.  
- **Read (pull itératif, révisé 06/11/2026):** `SecureRecorder.openDecryptedStream(path)` returns a `DecryptedStreamReader` handle that encapsulates the native reader id; `readNext()` pulls **one decrypted block per call** (block = the on-disk sealed block, ≤ 16 KB of audio; the cursor lives on the native side), the last data block carries `isLast=true`, the call after it returns an empty block with the final `recovery` status, and `close()` releases the handle early on abandonment. Pull failures are normalized into `SecureRecorderError`. The legacy push path (`stream(path)` + `onAudioChunkDecrypted` events) was removed on 06/11/2026 from JS and both native modules — it forced async consumers to hand-roll buffering and was never exploitable; the shred-after-consumption it performed moves to an explicit native `destroy(path)` at milestone 3.

**AI engine**
- **Pattern (acté 28/10/2026, révisé 06/11/2026) : « Pull itératif »** – the app pulls decrypted chunks sequentially through a `DecryptedStreamReader` handle; order and pace are guaranteed by construction, so async consumers (VAD/ASR per segment) never overlap. No `readChunkAt(offset)` random access exists (sequential cursor only), and no consumption events — the push pattern forced every async consumer to hand-roll buffering and sequencing.
- **Why streaming (founding constraints) :** une séance de 4 h ≈ 460 Mo de PCM (16 kHz, 16 bits, mono) → jamais tout en RAM d'un coup ; le déchiffré n'existe qu'en RAM (jamais sur disque en clair) ; les modèles consomment des fenêtres fixes (VAD par trames, Whisper ~30 s) que l'orchestrateur assemble au fil des chunks puis libère.
- **Models:** Speaker CAM++ (biocode, 512-d, `.pte` XNNPACK), VAD (Silero v5 conservé ; FSMN pré-packagé react-native-executorch en alternative swap-friendly), ASR (cible = **Whisper large-v3-turbo** exporté en `.pte` ExecuTorch custom — qualité de la variante quantifiée **en cours de validation** sur le runtime ExecuTorch ; **Parakeet-TDT disqualifié** bench 10/11/2026 : bascule FR→EN même sur audio propre — 57,6 % WER en fp32 officiel sur les fenêtres corrigées, 89,6 % une fois déployé en int8 ; d'où la règle : toute variante quantifiée est revalidée sur le runtime cible avant adoption. Plan B v1 : whisper-small pré-packagé catalogue react-native-executorch, WER ×2), PitchModel (CREPE — déjà porté sur un programme ExecuTorch figé, remis en cause, SwiftF0 évalué). Doctrine (acté 28/10) : privilégier le **catalogue pré-packagé** react-native-executorch ; export/hébergement custom seulement si aucun modèle ne couvre le besoin — ici le catalogue ne propose que tiny/base/small, d'où l'export custom turbo. Les programmes ExecuTorch sont **figés en taille d'entrée** — requis pour la correction ORT mobile historique (le graphe dynamique original était exécuté faux, silencieusement, par onnxruntime mobile).  
- **Language-aware model selection:** For language-dependent use cases (notably ASR), the config API exposes one entry per role with a `variants` array (each variant has `language`, `id`, `url`, etc.). The app selects one variant by **app/device language** to reduce download size (e.g. English-only ASR when the phone is in English). No duplicate role keys; client resolves to a single asset per use_case.  
- **Langue ASR (décision 14/11/2026, remplace le bench 10/11) :** la langue est **toujours imposée** — plus de détection libre (c'est ce qui a disqualifié Parakeet : bascule FR→EN, 13/20 fenêtres du podcast en anglais) et plus de liste de langues candidates à l'onboarding. Le contrat moteur (`AsrEngine.transcribe(audio, { language })`) prend une **langue obligatoire** ; un moteur qui ne la supporte pas refuse (`AsrException` — Parakeet ne transcrit que `fr`). **Modèle de données :** langue par défaut sur le **Therapist** (posée à l'onboarding, un seul choix de langue de travail), langue sur chaque **Encounter** (préremplie avec la langue par défaut, modifiable par séance), transmise par le pipeline au moteur à chaque appel. Le dev console transcrit en `fr` en attendant la persistance.  
- **Segmentation (règles v3, 13/11/2026 — remplacent la politique héritée) :** coupes **uniquement dans les silences VAD** (gap > 500 ms), jamais au milieu d’un run de parole · **marge de 200 ms** autour de chaque run voiced · **silences courts (≤ 500 ms) conservés** dans l’audio du run (audio continu, aucun joint) · **aucune parole jetée quelle que soit sa durée** — la politique héritée « segment < 2 s → jeté » (`AudioCutter.MIN_SEGMENT_DURATION_MS` + `dropSegment`) est retirée : sur la fixture podcast elle a fait perdre **11 % de la parole** (63 s / 10 min : trous inter-fenêtres + tout run voiced < 2 s ; mesures `fixtures-local/missing_segments.py`) · run ≤ **30 s** bord à bord (l’ancien budget de 28 s hérité de Parakeet est aligné sur l’entrée Whisper) · run de parole > 30 s sans pause → coupe au **point d’énergie minimale** des 5 dernières secondes, sans déduplication · run < 5 s jamais isolé (rattaché au suivant, ou au précédent en fin de flux). Invariant **« zéro perte »** testé en Jest : chaque échantillon voiced appartient à exactement un run. **Implémentée le 13/11** (`AudioCutter` + `AsrRunInputBuilder` ; suite zéro perte verte : `tests/Pipeline/AudioCutterZeroLoss.test.ts`). Les seuils vivent dans **`AudioCutterPolicy`** (durées en ms, injectée au pipeline via `forAsr(maxRunMs)`) : `maxRunMs` = durée maximale d’un run de parole — l’entrée figée du modèle ASR actif (`Asr.MAX_AUDIO_MS` — 30 s pour turbo, 28 s pour Parakeet-TDT), jamais une constante du cutter — changer d'ASR ne touche que le wiring (`StreamTranscriberFactory` / `EncounterDiarizerFactory`). Le chemin pull est mutualisé dans **`AsrInputSource`** (AsyncGenerator : decrypt → convert → VAD → cut) : transcription et diarization consomment le même flux et traitent chaque input au fil de l'eau, sans accumulation mémoire. **Diarization découplée (14/11/2026)** : la fenêtre ASR (≤ 30 s) sert uniquement à la transcription ; le diarizer rejoue le flux avec sa propre policy (`AudioCutterPolicy.forDiarization()` — phrases courtes ≤ 5 s pour des empreintes CAM++ mono-voix), construit une **`SpeakerTimeline`** (spans consécutifs, zéro perte — span trop court pour une empreinte fiable = label déduit du voisin, confiance basse) et attribue chaque **`TimedText`** (unité « texte horodaté » { startMs, endMs, text } — contrat Whisper timestamps ; l'adaptateur Parakeet temporaire regroupe ses tokens en une unité par phrase VAD) au **locuteur majoritaire** de son intervalle : unité à cheval sur deux locuteurs = jamais coupée, `speakerConfidence` diluée. Limite assumée : attribution thérapeute vs « autre » — toute voix non-thérapeute est groupée en « patient » (hypothèse deux locuteurs). Instrumentation : nb d'appels CAM++ + durée d'embedding loggés par replay. Plan : `docs/plan-audiocutter-v3.md`.

**Status:** ✅ **Done** – EncryptionStream, DekEnvelope, SealedAudioBlock, StreamDecryptionManager, pull itératif `openDecryptedStream`/`readNext`/`close` (chemin push supprimé 06/11/2026). 🚧 **WIP** – Pull orchestrator (`StreamTranscriber` moteur jalon 2 ✅ 06/11 ; persistance/checkpoint `QueueItem.processingOffset` restants, jalon 3). ✅ **P2 verdict** – ExecuTorch primary (Porte 1 build iOS+Android ; Porte 2 interchangeabilité device, cosinus 1.0) ; reste à compléter : mesure RAM + devices physiques.

---

## 7. Computational psychiatry & acoustic biomarkers (planned)

**Scope:** This section describes the intended analysis framework for presenting objective physical measurements to therapists. Implementation is **planned for later**; **most of the computation and aggregation will run server-side**. The app’s role is to capture and upload canonical inputs (e.g. VoiceFrame time-series, transcript); the server derives higher-order indices and longitudinal baselines.

### 7.1 Objective neutrality principle

The system does **not** provide diagnoses. It provides **objective physical measurements (Acoustic Biomarkers)** to augment the therapist’s clinical intuition. The primary value lies in **longitudinal tracking**: comparing a patient’s current-session metrics against their own historical baseline (Δ_t = Value_t − Value_baseline).

### 7.2 Core acoustic biomarkers

**A. Prosodic variability (F₀ / pitch)**

- **Reduced F₀ variance (monotony):** “Flat” vocal melody; often correlated with MDD, blunted affect, or emotional withdrawal.
- **Increased mean F₀:** Higher-than-baseline average pitch; frequently associated with anxiety, acute stress, or emerging manic phases.
- **Baseline instability:** Erratic pitch shifts; may indicate emotional dysregulation or high acute distress.

**B. Micro-perturbations (stability metrics)**

These require **cycle-to-cycle analysis of the raw audio**: jitter compares consecutive glottal cycles (a few ms each), shimmer compares consecutive cycle amplitudes. They are therefore **not derivable from VoiceFrame time-series** (one value per ~10 ms) — and CREPE does not extract them either: CREPE estimates F0 once per ~10 ms frame, which is the pitch *input*, not a jitter/shimmer estimator. If kept in scope, they must be computed **on-device** from the raw audio (open decision, §7.3). Often imperceptible to the human ear but indicate physiological tension.

- **Jitter (frequency instability):** Micro-tremors in pitch; linked to anxiety, neurological fatigue, or high cognitive load.
- **Shimmer (amplitude instability):** Micro-fluctuations in volume/energy; correlated with vocal fatigue, breathiness, or burnout-related exhaustion.

**C. Temporal & rhythmic dynamics**

- **Articulation rate (syllables/sec):** Decrease → bradypsychia, depressive inhibition, or medication sedation; increase → pressured speech, flight of ideas, or hypomanic agitation.
- **Response latency:** Silent gap between therapist prompt and patient response; increase → higher cognitive load, psychomotor retardation, or early neurodegenerative signs.
- **Pause-to-speech ratio:** Increased intra-phrase pausing suggests word-finding difficulties or fragmented thought processes.

**D. Spectral quality (timbre)**

- **Spectral tilt:** Steeper tilt → “dull” or “muffled” voice, often linked to low vitality or apathy.
- **Vowel space area (VSA):** Shrinkage → mumbled or “crushed” speech, often a marker of cognitive fatigue or neurological impairment.

### 7.3 Analysis framework for therapists

To maintain clinical neutrality, indicators are presented as **indices of change** (not labels or diagnoses):

| Index           | Primary metric        | Clinical interpretation (neutral)                          |
|----------------|------------------------|------------------------------------------------------------|
| **Fluency**    | Timing / VAD / rate    | Assessment of psychomotor speed and cognitive flow.        |
| **Stability**  | Jitter / shimmer       | Assessment of physiological and emotional tension.         |
| **Melodic**    | F₀ range / variance    | Assessment of affective range and expressivity.             |
| **Timbral**    | Spectral tilt / VSA    | Assessment of vocal energy and articulatory precision.     |

**Implementation note:** the app captures canonical inputs (SpeechTurn transcript + timings, VoiceFrame time-series); what the **server** can derive depends on what those inputs actually contain. Feasibility with the current schema:

| Biomarker | Required data | Derivable server-side with current schema? | Else: on-device computation possible? |
|-----------|--------------|---------------------------------------------|----------------------------------------|
| Articulation rate | SpeechTurn timings + transcript | ✅ Yes | — |
| Response latency | SpeechTurn timings (gaps between turns) | ✅ Yes | — |
| Pause-to-speech ratio | VAD / SpeechTurn timings | ✅ Yes | — |
| F0 variance / mean F0 | VoiceFrame.pitch series | ✅ Yes | — |
| Spectral tilt | VoiceFrame.spectralTilt series | ✅ Yes (field defined per frame) | — |
| Jitter | Raw audio, glottal cycle-to-cycle (few ms) | ❌ No (VoiceFrame = 1 value / ~10 ms) | ✅ Yes (DSP on device) |
| Shimmer | Raw audio, amplitude cycle-to-cycle | ❌ No | ✅ Yes (DSP on device) |
| Formants (F1, F2) | Raw audio (spectral analysis) | ❌ No — raw audio never leaves the device | ✅ Yes (DSP on device) |
| VSA (vowel space area) | Formants F1/F2 | ❌ No | ✅ Yes (from on-device formants) |
| HNR | Raw audio (periodic vs non-periodic energy) | ⚠️ Proxy only, via VoiceFrame.periodicity | ✅ Yes |

**Open decision (not settled):** for the ❌ rows, two options remain on the table — (1) compute on-device and upload the result as **atomic metrics** (per segment / per speech turn, with the schema impact that implies), or (2) drop them from scope. Note also that **no code currently produces VoiceFrames** — the DSP pipeline is Phase 2, not started — so the ✅ rows above describe what the schema will permit, not what exists today. The app does not compute or display any clinical index; that is reserved for a future server and therapist-facing UI.

### 7.4 Evidence base and limitations

**What academia supports:** Meta-analyses and systematic reviews show that **speech acoustics correlate with psychiatric conditions at the group level** (e.g. depression vs healthy controls): prosodic features (F₀, intensity, speech rate, jitter/shimmer) are the most replicated; effect sizes are moderate to large for pitch and loudness in MDD; automated detection reaches AUC ~0.89–0.91 in research settings. **Longitudinal and within-person change** is supported: e.g. speech rate and response latency track symptom severity over time; response latencies have been used in clinical trials (e.g. bipolar depression) to enrich samples and measure treatment effect. So we can reasonably offer **aggregate indices of change** (Fluency, Stability, Melodic, Timbral) and **comparison to the patient’s own baseline** (Δ_t), not one-off “scores.”

**What we cannot deduce:** There is **no precise, one-to-one mapping** from a single metric to a diagnosis or condition. Studies differ by task, language, recording setup, and population; many have methodological bias; generalizability to real-world therapy sessions is limited. Some metrics (e.g. jitter/shimmer) show inconsistent results across disorders (e.g. no significant difference across mood states in some bipolar studies). So the system will **not** infer “this pattern ⇒ MDD” or “this value ⇒ anxiety”; it will provide **global, neutral indices** and **deviations from the patient’s baseline**, leaving interpretation to the clinician. The table in §7.3 and the biomarker descriptions in §7.2 are **interpretative aids** (in line with published correlates), not deterministic deductions.

---

## 8. AI / Cursor rules (summary)

- **Time:** Use integer milliseconds for duration/timestamp (once codebase is aligned).
- **Audio:** Assume UNPROCESSED/RAW; do not add AGC, filters, or noise reduction.
- **Boilerplate:** Prefer compact classes (e.g. in Type.ts) to limit sprawl.
- **Context:** Refer to `@archi_doc.md` for data flow and schema.

---

## 9. Roadmap & implementation status

### Phase 1 – Model assets

| Task | Status |
|------|--------|
| Silero VAD v5 (`silero_vad.onnx`) | ✅ Chosen + config-driven download pipeline (P1) ; FSMN VAD pré-packagé react-native-executorch = alternative swap-friendly (décision interchangeabilité) |
| Whisper Medium (e.g. int8, ~500–800 MB) | ❌ Remplacé (bench 10/11/2026) : **Whisper large-v3-turbo** (809M) export custom `.pte` ExecuTorch — qualité de la variante quantifiée **en cours de validation** sur le runtime ExecuTorch. Les WER mesurés en ggml q5_0 (15,8 % vs 17,7 % fp32) servent d'objectif, pas de preuve — précédent Parakeet : 57,6 % WER en fp32 → 89,6 % une fois déployé en int8. **Parakeet-TDT disqualifié** (bascule FR→EN même sur audio propre) ; plan B v1 : whisper-small pré-packagé (WER5 30,4 %, ×2) ; alternatives fr distillées dec8/dec16 (MIT) mesurées en ggml q5_0 (WER5 19,1 % / 15,1 %) — à revalider en ExecuTorch si retenues |
| Speaker: CAM++ (e.g. 512-d) | ✅ Validé P1 (config.yaml 3D-Speaker, embed_dim réel 512) + P2 (`.pte` XNNPACK exporté, interchangeable ORT↔ExecuTorch, cosinus 1.0 device) |
| PitchModel f0: CREPE | 🚧 Conservé mais remis en cause — SwiftF0 (~42× plus rapide CPU) à évaluer (P3) |
| Language-specific ASR (e.g. en-only vs multilingual) | ✅ Sélection par langue implémentée (`InferenceModelInstaller` + `ModelArtifactDownloader.isModelDownloaded`) |

### Phase 2 – DSP utilities (e.g. AudioUtils)

| Task | Status |
|------|--------|
| `pcm16ToFloat32` (lossless) | ❌ Not started |
| EBU R128 normalization (transcript only) | ❌ Not started |

**Note:** Micro-prosody (jitter, shimmer, HNR) is **not derivable server-side** from VoiceFrame time-series (see the feasibility table in §7.3): jitter and shimmer need glottal-cycle raw audio, HNR only has a per-frame proxy (`periodicity`). On-device DSP or scope drop is an open decision; not implemented in the app either way.

### Phase 3 – Inference engine (e.g. OfflineTranscriber)

| Task | Status |
|------|--------|
| ONNX graph optimizations / NPU | ✅ Remplacé par le verdict P2 : **ExecuTorch moteur principal et unique** (XNNPACK/CoreML/MLX) — ONNX InferenceModelRegistry a été retiré de l'app (plus d'import ni de dépendance), il n'a jamais été un fallback runtime ; graphes figés obligatoires (bug ORT mobile historique sur graphe dynamique, silencieux) |
| Biocode projection (speaker vector → practitioner key) | 🚧 WIP – Biocode service exists |
| Multi-pass: diarization/VAD → word-level Whisper → acoustic sync | 🚧 WIP – AudioProcessing pipeline; full multi-pass not done |
| Formants (F1, F2) / vowel space | ❌ Not started |

**Comments (Phase 3):**
- **Multi-pass:** (1) Run VAD and/or diarization to get segments (who speaks when). (2) Run Whisper per segment for word-level timestamps. (3) Acoustic sync: align transcript words with prosody frames (VoiceFrame) on the same time base so server can compute the server-derivable metrics per word or per speechTurn (timing, F0 statistics, spectral tilt — see §7.3 table).
- **Formants (F1, F2) / vowel space:** Spectral peaks of the vocal tract (vowel quality). Vowel space (e.g. F1–F2 plot) requires raw-audio spectral analysis: **not derivable server-side** (raw audio never leaves the device). If kept in scope it must be computed on-device (open decision, §7.3).

### Phase 4 – Deep data output & checkpointing

| Task | Status |
|------|--------|
| High-density result type (e.g. HighResTranscription with `clinical_metrics`, `words`) | ❌ Not started |
| Checkpoint per segment in SQLite for resume | 🚧 WIP – `QueueItem.processingOffset` supports resume; segment-level checkpoint TBD |

### Vigilance

- Whisper hallucinations (VAD should trim long silences).
- Raw speaker embedding must be overwritten after biocode projection; no biometrics on disk.
- Acoustic analysis windows aligned with Whisper timestamps.

### Bugs ouverts / risques connus

- **Gels sur émulateur Android** pendant les sessions longues, avec suspicion de consommation/fuite mémoire native des programmes d'inférence — à instrumenter (RSS par programme) avant le bench turbo.
- **`Asr model not initialized`** (`src/InferenceModel/Model/Asr.ts`) : observé sur device lors de runs de transcription — la garantie d'initialisation de l'ASR avant le premier appel n'est pas démontrée ; investigation en cours.
- **Durabilité base de données** : écritures ORM visibles en session mais suspectées perdues après kill du process sur device. Non reproductible sur Mac avec un SQLite réel (tests `KyselyExpoDurability` verts : persist en autocommit, transactional, rollback, erreurs non avalées) ; l'hypothèse d'un commit no-op dans kysely-expo est contredite statiquement (natif expo-sqlite : `run()` → `sqlite3_step()` → SQLITE_DONE pour COMMIT) et dynamiquement. **Validation device PASSÉE (10/11/2026)** : vault neuf sur émulateur Pixel 8 (build SQLCipher), `DatabaseSurvivalProbe` logge nbMarkers 1 → 2 → 3 sur deux force-stops, nbTherapists = 1 constant ; la cause historique (`EXPO_PUBLIC_CLEAR_DB_ON_LAUNCH=true` puis purge `schema.update()` des tables hors schéma) est corrigée (flag `false` + `safe: true`).

---

## 10. Company & product context (Tiro)

- **Vision:** “Verify, don’t trust” – digital institution, not classic SaaS.  
- **Mission:** Best clinical tool for therapists + largest anonymized dataset for mental health research.  
- **Legal:** SCIC (cooperative); anti-acquisition lock; multi-stakeholder governance (employees, scientists, users).  
- **Tech:** Audio and identity never leave the device; NER + encryption; cloud gets only anonymized/metadata.  
- **Business:** Productivity tool (≈49–69 €/month); subscriptions fund infra and research dataset; break-even ~200–300 subscribers.

**Launch roadmap:** Alpha science (committee, NER validation) → SCIC creation → Commercial (month 6).

---

## 11. Implementation status summary

| Area | Status | Notes |
|------|--------|-------|
| Philosophy & principles | ✅ Done | Documented and reflected in design |
| AudioConfig 16 kHz raw | ✅ Done | iOS/Android |
| AES-256-GCM chunked encryption | ✅ Done | EncryptionStream, StreamDecryptionManager |
| Entities (Encounter, Transcription, ProsodyMetrics, Patient, QueueItem) | ✅ Done | SpeechTurn, VoiceFrame, DetectedSpeakerProfile |
| QueueItem resumable (processingOffset) | ✅ Done | |
| Incognito flag (Encounter.isIncognito) | ✅ Done | |
| Decryption API (pull itératif) | ✅ Done | Pull acté 06/11/2026 : handle objet `DecryptedStreamReader` (`readNext`/`close`, id natif encapsulé) ; chemin push legacy supprimé JS + natif ; le déchiffré n'existe qu'en RAM, fenêtres moteur assemblées au fil des blocs |
| Time units (ms) | ✅ Done | SpeechTurn, VoiceFrame, Encounter.totalDuration all in milliseconds |
| VoiceFrame naming (startTime, periodicity) | ✅ Done | Doc and code aligned |
| Pull orchestrator (DecryptedStreamReader → VAD/ASR) | 🚧 WIP | Moteur jalon 2 ✅ 06/11 (`StreamTranscriber` TDD) ; persistance/checkpoint restants (jalon 3) |
| Inference pipeline (ExecuTorch) | 🚧 WIP | Backend unique `ReactNativeExecuTorchBackend` (react-native-executorch 0.10.7) ; SpeakerEmbeddingModel (`.pte` XNNPACK, cosinus 1.0 P2), VAD, PitchModel (CREPE porté ExecuTorch), ASR = Parakeet TDT déployé (disqualifié, à remplacer par turbo) ; ONNX InferenceModelRegistry retiré de l'app |
| High-fidelity models (Whisper large-v3-turbo, CREPE pitch, CAM++ speaker) | 🚧 WIP | CREPE (ExecuTorch) et CAM++ (`.pte`) en place ; ASR turbo en export/validation ; config-driven rollout |
| DSP (client: pcm16ToFloat32, EBU R128 transcript only) | ❌ Not started | Micro-prosody (jitter/shimmer/HNR) is NOT server-side derivable from prosody metrics — see §7.3 table and open decision |
| HighResTranscription & segment checkpointing | ❌ Not started | |

---

**External:** [Spreadsheet link](https://docs.google.com/spreadsheets/d/1eOSiy02ZCEH_fV4tQDywnhucfRn-o37jRnk4xZGJwVo/edit?gid=0#gid=0)
