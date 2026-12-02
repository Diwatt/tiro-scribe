# Bench device (Firebase Test Lab) — plan futur

> Document de capitalisation : tout le travail d'implémentation a été retiré du
> dépôt (décision du 08/11/2026) car le bench a été construit **avant que la
> pipeline ne soit terminée**. Ce document garde la mission, l'architecture
> validée, les mécanismes vérifiés et l'ordre de reprise, pour reconstruire le
> bench au bon moment sans repartir de zéro.

## Pourquoi on a arrêté

Le bench mesure le **runtime réel de la pipeline d'inférence**. Tant que la
pipeline n'existe pas complètement (decrypt → Silero VAD → ASR → voice ID →
embeddings), mesurer est sans objet : les chiffres ne diraient rien de la
réalité future. La refonte du bench est donc repoussée après l'achèvement de la
pipeline.

## Mission

> Trouver le **plancher matériel qui tient le runtime de traitement différé
> complet** — decrypt → Silero VAD → ASR (Parakeet) → voice ID (CAM++) →
> embeddings — en conditions prod (release, JS embarqué Hermes, vraie pipeline).
> L'UI n'est pas l'objet du test : elle suivra partout.

Verdict **PASSED / FAILED** par appareil contre `thresholds.json` (RTF médian,
pic mémoire RSS, WER transcript, plantages/OOM), pour déterminer la **config
matérielle minimale** supportée. Firebase Test Lab Game Loop, Android d'abord
(iOS en phase 2), plan Spark (5 tests physiques/jour) pendant la mise au point.

## Prérequis avant toute reprise

1. **Pipeline terminée** : decrypt natif, VAD, ASR et speaker (CAM++) chargés et
   fonctionnels dans l'app — le bench appelle la vraie stack via
   `StreamTranscriber` + `SpeakerEmbedder`, jamais une réimplémentation.
2. **Fixtures audio produit** : enregistrements réels convertis en 16 kHz mono
   16-bit — `psycho_tcc_16k.wav` (~50 min, TCC) et
   `entretien_clinique_lea_16k.wav` (~13 min), produits depuis
   `psycho-tcc.mp3` / `entretien-clinique-lea.mp3` (`ffmpeg -i in.mp3 -ar 16000
   -ac 1 -sample_fmt s16 out.wav`). L'ancienne fixture TTS
   (`bench_long_16k.wav`, voix Thomas/Amélie ×7, silences 1,2 s) est supprimée
   avec son générateur `gen_bench_long.py`.
3. ⚠️ **L'upload HF public est incompatible avec ces fixtures** : voix réelles
   → elles ne quittent jamais la machine de dev ni l'appareil (l'ancien plan
   « fixture sur HF + sha256 épinglé » ne vaut que pour du 100 % synthétique).
   Le bench APK devra recevoir le fixture par copie manuelle dans Documents
   (même chemin que la DevConsole Ingest), jamais par téléchargement.

## Architecture validée (à reprendre telle quelle)

**Un APK bench dédié** — jamais un mode greffé dans l'app prod (règle
AGENTS.md : « test harness = dedicated binary with its own entry point; its
code and config live under tests/ »). La prod ne contient aucune trace du
bench : pas de flag Babel, pas de blocklist Metro, pas de réflexion.

- **Entry JS séparé** : `tests/DeviceBench/Entry.ts` — enregistre un root
  minimal (`AppRegistry.registerComponent('main', ...)`) et lance le runner.
  L'entry prod (`index.js`) reste intact.
- **Entry sélectionné par `ENTRY_FILE`** : variable d'environnement du plugin
  Gradle React Native, **vérifiée dans les sources RN 0.88**
  (`node_modules/@react-native/gradle-plugin`, `PathUtils.kt`) — priorité :
  env `ENTRY_FILE` (résolu relatif à la racine RN) > `react { entryFile }` >
  `index.android.js` > `index.js`. La task `createBundleBenchJsAndAssets` est
  créée pour tout variant non-debuggable. **Aucun hack Gradle nécessaire.**
- **Build type Gradle `bench`** : `initWith(release)`, `applicationIdSuffix
  '.bench'` (installe à côté de la prod), non debuggable → JS embarqué.
- **Source set `android/app/src/bench/`** :
  - `GameLoopModule.kt` (pont natif `NativeModules.GameLoop`),
    `GameLoopPackage.kt`,
  - `BenchApplication.kt` : sous-classe de `MainApplication` (classe `open`)
    qui ajoute `GameLoopPackage()` aux packages autolinkés ;
  - manifest overlay : intent-filter `com.google.intent.action.TEST_LOOP` sur
    `MainActivity` + `<application android:name=".BenchApplication"
    tools:replace="android:name">`.
- **Pont natif indispensable** (APIs inaccessibles depuis Hermes) :
  - lire l'intent TEST_LOOP + le numéro de scénario + l'URI du fichier de
    résultats (`intent.data`),
  - rapport device : `Build.MODEL/MANUFACTURER/VERSION.RELEASE/SDK_INT`,
    `ActivityManager.MemoryInfo.totalMem`, `InferenceModelRegistry.availableProcessors()`,
  - pic RSS process : `/proc/self/status` → `VmHWM` (kB × 1024),
  - écrire le JSON de résultats via `contentResolver.openOutputStream(uri)`
    (accepte `file://` et `content://`) puis `activity.finish()`.
- **ProGuard** : aucun keep nécessaire (plus de réflexion ; les classes du
  source set bench sont référencées statiquement).

## Runner JS — structure des classes (dans `tests/DeviceBench/`)

Une classe par fichier, nommée par rôle (pas de préfixe répétant le dossier),
tests Jest co-locatés, barrel `index.ts` :

| Classe | Rôle |
|---|---|
| `GameLoop` | orchestrateur du protocole complet ; chaque erreur produit quand même un JSON FAILED |
| `DatabaseSession` | wipe des restes d'install précédente (keyfile + `Database.reset()`) puis `Database.initialize` sur clé RAM jamais persistée — **la DB est requise** : le ModelArtifactDownloader persiste sa queue (`ModelDownloadQueue` → `DownloadQueue`) |
| `Fixture` | WAV embarqué (asset) → PCM mono 16 kHz → chiffrement en session `.dat` via le vrai `SecureRecorder.encryptBytes` (clé hardware) — le pipeline réel est préservé ; le PCM décodé reste en RAM pour la phase voice ID |
| `LaunchInfo` | TEST_LOOP ? scénario = nombre de passages mesurés (1..3, défaut 2, défaut Test Lab ne permet pas d'extras) |
| `DeviceReport` | modèle, fabricant, version Android, API level, RAM totale, cœurs |
| `ModelCatalog` | remplace le `InferenceModelConfigProvider` API : catalogue embarqué (miroir de `db.json`) pour télécharger depuis HF sans backend |
| `NativeBridge` | face JS du pont natif (`NativeModules.GameLoop`) |
| `ModelDownloadMetric` | timings de téléchargement par capability (`vadMs`, `asrMs`, `speakerMs`, `totalMs`) — chronométré à part, jamais dans le RTF |
| `PassMetric` / `MedianMetric` | RTF d'un passage = **(temps pipeline + `speakerMs`) / durée audio** ; phases : decryptMs, convertMs, vadMs, cutMs, asrMs, speakerMs ; médiane par composante |
| `SpeakerPhase` | voice ID : découpe du PCM aux bornes de chaque speechTurn (`SpeechTurn.startTime/endTime` en ms × `AudioSegmentExtractor.SAMPLES_PER_MS`) → `SpeakerVectorExtractor.extract()` |
| `Transcript` / `TranscriptMatch` / `WordErrorRate` | transcript joint, comparaison exacte ou WER (WER ≤ 10 % recommandé : l'identité stricte entre SoCs est fragile) |
| `VerdictDecider` / `VerdictReport` / `FailureReason` | décision pure contre les thresholds ; un appareil qui rate est un RÉSULTAT, jamais un échec CI |
| `Result` | payload JSON versionnée (schéma ci-dessous) |

Points d'intégration avec l'app :
- téléchargements : `Container.get(ModelArtifactDownloader).ensureDownloaded('vad' |
  'asr' | 'speaker_id')` ;
- transcription : `Container.get(StreamTranscriberFactory).create()` puis
  `transcriber.transcribe(datPath)` (déchiffrement natif inclus) ;
- voice ID : `Container.get(SpeakerVectorExtractor)` (deps :
  `SpeakerMelSpectrogramExtractor` + `InferenceModelRegistry`, chargement lazy `SpeakerEmbeddingModel.CAPABILITY`) ;
- **capability speaker** : le modèle CAM++ est déjà sur le repo HF
  (`speaker_id/encoder.pte`, 29 190 784 octets, sha256
  `07ea7af2072ca3fe7960d18d1db7195d2be962e613f902f65dd845a0af928010` ;
  `speaker_id/config.yaml`, 1 569 octets, sha256
  `2001f5334a8737b558a0fe6a23c30a92f244461512bf60896d3269d2fcc27821`) —
  à ajouter au catalogue embarqué (roles `encoder` + `config`).

## Protocole de mesure

1. Session DB (clé RAM) → fixture chiffré sur l'appareil (chronométré à part).
2. Téléchargement des modèles HF (vad, asr, speaker_id) — chronométré à part
   par capability.
3. **Passage de chauffe** (non compté, timings enregistrés).
4. N passages mesurés (le scénario Test Lab) : transcription complète + phase
   speaker par speechTurn → RTF par passage.
5. Médiane des passages → verdict contre `tests/DeviceBench/thresholds.json`
   (versionné, ajustable sans rebuild) : `maxRtf: 0.5`, `maxMemoryPeakBytes`,
   `transcriptMode: "wer"`, `maxWer: 0.1`, `referenceTranscript` (vide =
   comparaison sautée, `TRANSCRIPT_UNCHECKED`, jamais un échec).
6. JSON de résultats écrit à l'URI Test Lab + `finish()`.

## Schéma du résultat JSON (par appareil)

```json
{
  "schemaVersion": 1,
  "scenario": 2,
  "device": { "model", "manufacturer", "androidVersion", "apiLevel", "totalRamBytes", "cpuCoreCount" },
  "fixture": { "name", "source", "sha256", "durationMs", "encryptionMs" },
  "modelDownloadMs": { "vadMs", "asrMs", "speakerMs", "totalMs" },
  "runs": { "warmup": PassMetric|null, "passes": PassMetric[], "median": PassMetric|null },
  "memoryPeakBytes": number|null,
  "transcript": "…",
  "wer": number|null,
  "isTranscriptChecked": boolean,
  "isOutOfMemory": boolean,
  "errors": ["…"],
  "verdict": "PASSED|FAILED",
  "verdictReasons": ["CRASH|OUT_OF_MEMORY|RUNTIME_ERROR|RTF_EXCEEDED|MEMORY_EXCEEDED|TRANSCRIPT_MISMATCH|WER_EXCEEDED"]
}
```

## CI (à recréer : `.github/workflows/device-bench.yml` + scripts TS)

- `workflow_dispatch` **uniquement** (quota Spark : 5 tests physiques/jour ;
  la matrice complète coûte sur Blaze). Inputs : `profile` (`smoke` = 1 Pixel 8
  de référence ; `full` = 10 appareils, entrées Samsung à valider contre le
  catalogue avant tout run — un ID invalide fait échouer la requête gcloud
  entière) et `passes` (défaut 2).
- Étapes : checkout → pnpm/Node 24 → JDK 17 (ubuntu-latest a déjà l'Android
  SDK) → téléchargement du fixture + vérif sha256 → `assembleBench` avec
  `ENTRY_FILE=tests/DeviceBench/Entry.ts` → `gcloud firebase test android run
  --type game-loop` → download des JSON du bucket → agrégation markdown dans
  le job summary → artefacts.
- Scripts helpers TS (convention `HeavyTask.ts` : classes, entry
  `process.argv[1] === import.meta.filename`, invocation
  `node scripts/X.ts` — `scripts/package.json` déclare `"type": "module"`) :
  - `DeviceBenchMatrix` : profil → flags `--device model=...,version=...` ;
  - `DeviceBenchAggregate` : JSON du bucket → tableau markdown (appareil, OS,
    RAM, RTF médian, pic mémoire, verdict ✅/❌, raison). **Piège corrigé en
    2026-11 : lire `runs.median`, pas `payload.median` (absent du JSON) — tous
    les résultats auraient été marqués INVALID_RESULT.** Valider la payload
    avec un schéma Zod (donnée externe du bucket).
- Politique d'échec : le job échoue uniquement si l'infrastructure échoue
  (build, auth gcloud, zéro JSON de résultat).

## Test local sur émulateur

```bash
# via le garde-fou mémoire (jamais gradlew nu sur le dev Mac)
ENTRY_FILE=tests/DeviceBench/Entry.ts pnpm heavy bench-android 40 android/gradlew -p android assembleBench

adb install -r android/app/build/outputs/apk/bench/bench.apk
adb shell am start -n com.tiroscribe.app.bench/com.tiroscribe.app.MainActivity \
  -a com.google.intent.action.TEST_LOOP \
  -d "file:///data/data/com.tiroscribe.app.bench/files/bench-results.json" \
  --ei scenario 2
adb logcat -s ReactNativeJS:V
```

Rappel mémoire : l'app bench charge l'ASR complet — un AVD de 2 Go se fait
tuer par lmkd, garder 4 Go (cf. AGENTS.md).

## InferenceModelInstaller Google Cloud / Firebase (une seule fois)

1. APIs : Cloud Testing (`testing.googleapis.com`) + Cloud Tool Results
   (`toolresults.googleapis.com`).
2. Bucket dédié : `gcloud storage buckets create gs://tiro-scribe-bench-results
   --location=europe-west1`.
3. Compte de service `tiro-bench-ci` avec les rôles par paires (doc IAM Test
   Lab, pas de `roles/editor`) : `roles/cloudtestservice.testAdmin` +
   `roles/firebase.analyticsViewer` + `roles/storage.objectAdmin` **sur le
   bucket uniquement**.
4. Workload Identity Federation GitHub ↔ Google Cloud (OIDC, condition
   restreinte au dépôt) — pas de clé JSON dans les secrets.
5. Variables/ secrets GitHub : `BENCH_FIREBASE_PROJECT_ID`,
   `BENCH_RESULTS_BUCKET`, `BENCH_WIF_PROVIDER`, `BENCH_SERVICE_ACCOUNT`.
6. Premier run smoke = 1 test/jour dépensé ; passer à Blaze quand la chaîne
   smoke est verte et que la matrice complète est nécessaire ; alerte budget
   20 $/mois (alertes 50/90/100 %).
7. ⚠️ Annonce Google (nov. 2026) : Test Lab en fin de vie au **30 septembre
   2027**, migration vers Developer Device Platform (GCP) — re-vérifier le
   guide officiel de migration avant d'investir du temps CI.

## Phase 2 — iOS (préparé, non implémenté)

- Runner : job `macos-latest` (signature), export `.ipa` dev/ad-hoc.
- Game Loop iOS : pas d'intent — URL scheme `firebase-game-loop://`
  (scénario dans `?scenario=N`), résultats dans `Documents/GameLoopResults/`,
  même JSON que Android → agrégation CI commune.
- Build bench iOS : configuration/scheme Xcode `bench` + mécanisme d'entry
  équivalent à `ENTRY_FILE` + pont natif Swift (device report via
  `ProcessInfo.processInfo` / Mach ; RSS peak via `task_vm_info`).
- Provisioning dédié au bundle bench (`com.tiroscribe.app.bench`).

## Ordre de reprise

1. Vérifier que la pipeline est complète et stable (decrypt → VAD → ASR →
   speaker chargés dans l'app).
2. Générer le fixture TTS, l'uploader sur HF, épingler le sha256.
3. Runner JS dans `tests/DeviceBench/` (classes du tableau ci-dessus) + tests
   Jest co-locatés.
4. Pont natif + source set `bench` + `BenchApplication` + manifest overlay.
5. Build type Gradle `bench` + validation `ENTRY_FILE` (build bench ET build
   release sans trace bench : grep des manifests mergés, `processBenchManifest`
   vs `processReleaseMainManifest`).
6. Scripts CI TS + workflow `device-bench.yml` (inputs inchangés).
7. InferenceModelInstaller GCP (section ci-dessus) puis premier run smoke sur Pixel 8.
