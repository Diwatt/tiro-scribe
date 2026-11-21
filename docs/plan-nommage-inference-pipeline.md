# Plan — nommage et arborescence de `InferenceModel/` et `Pipeline/`

Statut : plan de F., à appliquer après le lot E2E. Renommages et déplacements **purs**,
aucun changement de comportement. Doctrine habituelle (projet > TypeScript > Symfony).
Objectif : en lisant le nom d'un dossier, d'une classe ou d'une méthode, un développeur sait
ce que c'est sans ouvrir le fichier. La clarté prime sur la concision.

## 1. Principes

1. **Un mot = un sens** (glossaire à ajouter dans `AGENTS.md`) :
   **Step** = une étape du graphe du pipeline ; **Run** = le verbe exécuter ;
   **Profile** = le profil de traitement ; **Runtime** = ExecuTorch ; **Asr** = le contrat
   ASR générique ; **now** = l'heure ; **Model** = un modèle d'inférence chargé.
2. **Un dossier = une question**, nommée par un nom, jamais un verbe (`Segmentation/`,
   pas `Cut/`).
3. **Pas de fichiers en vrac** à la racine d'un domaine quand ils ont un sous-domaine.
4. **Pas de mots vides** seuls : `Manager`, `Processor`, `Collection`, `Setup`, `Type`.

## 2. Arborescence cible

```
src/
├── Exception/
│   └── SpeakerVectorExtractionException      (ex-InferenceModel/Speaker/…Error)
├── InferenceModel/                           les modèles et comment les exécuter
│   ├── InferenceModel, AbstractInferenceModel, InferenceModelRegistry
│   ├── Installation/                         télécharger et installer les modèles (ex-Download/)
│   ├── ExecuTorch/                           le moteur d'exécution
│   ├── Spectrogram/                          le front-end mel partagé
│   ├── Vad/                                  Silero
│   ├── Pitch/                                hauteur de voix
│   ├── SpeakerRecognition/                   empreinte de voix, biocode (ex-Speaker/)
│   └── Asr/
│       ├── AsrEngine                         le contrat
│       ├── Contract/                         ses objets (ex-Engine/)
│       ├── Transcript/                       texte daté
│       ├── Parakeet/
│       └── Whisper/
│           └── Decoding/                     les règles du token suivant
└── Pipeline/                                 le traitement d'une séance
    ├── Clock, SystemClock, PipelineTimings
    ├── Orchestration/                        qui tourne quand (cycle de vie, worker, file, graphe)
    ├── Steps/                                les étapes du graphe (ex-Step/)
    ├── Recording/                            lire l'enregistrement chiffré
    ├── Segmentation/                         où couper l'audio (ex-Cut/)
    ├── Diarization/                          qui parle (ex-Diarize/)
    ├── ComputeBudget/                        le téléphone peut-il se le permettre ?
    │   └── Data/
    ├── ModelLoading/                         charger et garder les modèles (ex-ModelLoader/)
    └── DeviceState/                          l'état du téléphone
```

Disparaissent : `InferenceModel/Model/` (chaque modèle rejoint sa capacité),
`InferenceModel/Download/`, `Pipeline/Cut/`, `Pipeline/Diarize/`, `Pipeline/Step/`,
`Pipeline/ModelLoader/`, et les fichiers en vrac de `InferenceModel/` et `Pipeline/`.

## 3. Correspondance complète (classe par classe)

`=` : inchangé. « déplacé de » : même nom, nouveau dossier.

#### `InferenceModel/`

| Classe | Avant | Méthodes renommées |
|---|---|---|
| `AbstractInferenceModel` | `AbstractModel` (`InferenceModel/Model/`) |  |
| `InferenceModel` | déplacé de `InferenceModel/Model/` |  |
| `InferenceModelRegistry` | `Runtime` |  |

#### `InferenceModel/Installation/`

| Classe | Avant | Méthodes renommées |
|---|---|---|
| `ActiveModelDownloads` | `ExecutorCollection` (`InferenceModel/Download/`) |  |
| `ChecksumVerifier` | déplacé de `InferenceModel/Download/` |  |
| `DownloadState` | extrait de `Type.ts` |  |
| `DownloadTask` | extrait de `Type.ts` |  |
| `FileDownloader` | déplacé de `InferenceModel/Download/` |  |
| `InferenceModelConfigProvider` | `ConfigProvider` (`InferenceModel/`) |  |
| `InferenceModelInstaller` | `Setup` (`InferenceModel/`) | isSetup → isInstalled |
| `ModelArtifact` | déplacé de `InferenceModel/Download/` |  |
| `ModelArtifactDownloader` | `Downloader` (`InferenceModel/`) |  |
| `ModelArtifactStorage` | déplacé de `InferenceModel/Download/` |  |
| `ModelDownload` | `DownloadTaskExecutor` (`InferenceModel/Download/`) |  |
| `ModelDownloadQueue` | `DownloadTaskManager` (`InferenceModel/Download/`) |  |
| `ModelDownloadQueueStats` | extrait de `Type.ts` |  |

#### `InferenceModel/ExecuTorch/`

| Classe | Avant | Méthodes renommées |
|---|---|---|
| `ExecuTorchBundle` | = |  |
| `ExecuTorchDimension` | = |  |
| `ExecuTorchParameter` | = |  |
| `ExecuTorchProgram` | = |  |
| `ExecuTorchProgramSchema` | = |  |
| `ExecuTorchRunInput` | = |  |
| `ExecuTorchRuntime` | = |  |
| `FixedLengthBuffer` | = |  |
| `ReactNativeExecuTorchBackend` | = |  |

#### `InferenceModel/Spectrogram/`

| Classe | Avant | Méthodes renommées |
|---|---|---|
| `AbstractMelGeometryOptions` | = |  |
| `LogMelSpectrogramOptions` | = |  |
| `MelFilterBankOptions` | = |  |
| `MelSpectrogram` | = |  |
| `MelSpectrogramExtractor` | = |  |
| `MelSpectrogramModule` | = |  |

#### `InferenceModel/Vad/`

| Classe | Avant | Méthodes renommées |
|---|---|---|
| `SileroVadModel` | `Vad` (`InferenceModel/Model/`) | run → getSpeechProbability |
| `SileroVadModelConfig` | `VadConfig` (`InferenceModel/Model/`) |  |

#### `InferenceModel/Pitch/`

| Classe | Avant | Méthodes renommées |
|---|---|---|
| `PitchEstimate` | déplacé de `InferenceModel/Model/` |  |
| `PitchModel` | `Pitch` (`InferenceModel/Model/`) | run → estimatePitch |
| `PitchModelConfig` | `PitchConfig` (`InferenceModel/Model/`) |  |

#### `InferenceModel/SpeakerRecognition/`

| Classe | Avant | Méthodes renommées |
|---|---|---|
| `Biocode` | déplacé de `InferenceModel/Speaker/` |  |
| `BiocodeFactory` | déplacé de `InferenceModel/Speaker/` |  |
| `BiocodeGenerator` | `SpeakerProcessor` (`InferenceModel/Speaker/`) | processAudio → generateFromAudio<br>createFromSpeakerVector → generateFromSpeakerVector |
| `SpeakerEmbeddingModel` | `SpeakerId` (`InferenceModel/Model/`) | run → extractEmbedding |
| `SpeakerEmbeddingModelConfig` | `SpeakerIdConfig` (`InferenceModel/Model/`) |  |
| `SpeakerMelSpectrogramExtractor` | déplacé de `InferenceModel/Speaker/` |  |
| `SpeakerVector` | déplacé de `InferenceModel/Speaker/` |  |
| `SpeakerVectorExtractor` | déplacé de `InferenceModel/Speaker/` |  |
| `TherapistVoiceReference` | déplacé de `InferenceModel/Speaker/` |  |
| `VoiceCalibrator` | déplacé de `InferenceModel/Speaker/` |  |

#### `InferenceModel/Asr/`

| Classe | Avant | Méthodes renommées |
|---|---|---|
| `AsrEngine` | = |  |

#### `InferenceModel/Asr/Contract/`

| Classe | Avant | Méthodes renommées |
|---|---|---|
| `AsrEngineCapabilities` | `AsrEngineProfile` (`InferenceModel/Asr/Engine/`) |  |
| `AsrEngineIdentity` | déplacé de `InferenceModel/Asr/Engine/` | getStamp → getVersionStamp |
| `AsrTranscription` | déplacé de `InferenceModel/Asr/Engine/` |  |
| `AsrTranscriptionOptions` | `AsrTranscribeOptions` (`InferenceModel/Asr/Engine/`) |  |
| `AsrTranscriptionReport` | `AsrTranscribeReport` (`InferenceModel/Asr/Engine/`) |  |

#### `InferenceModel/Asr/Transcript/`

| Classe | Avant | Méthodes renommées |
|---|---|---|
| `SpeechSegment` | = |  |
| `TimedText` | = |  |

#### `InferenceModel/Asr/Parakeet/`

| Classe | Avant | Méthodes renommées |
|---|---|---|
| `AsrMelSpectrogram` | = |  |
| `AsrVocabulary` | = |  |
| `MelNormalizer` | = |  |
| `MelProjector` | = |  |
| `ParakeetAsrModel` | `Asr` (`InferenceModel/Model/`) |  |
| `ParakeetEngine` | = |  |
| `ParakeetRunResult` | `AsrRunMetric` (`InferenceModel/Model/`) |  |
| `TdtGreedyDecoder` | = |  |
| `TdtGreedyDecoderOptions` | = |  |

#### `InferenceModel/Asr/Whisper/`

| Classe | Avant | Méthodes renommées |
|---|---|---|
| `WhisperEngine` | = |  |
| `WhisperModel` | = | memorizeAudio → cacheEncodedAudio<br>scoreNextTokens → computeNextTokenScores |
| `WhisperModelSettings` | = | languageId → getLanguageTokenId<br>transcribePrompt → buildTranscribePrompt |
| `WhisperTokenDecoder` | `WhisperTextDecoder` |  |
| `WhisperTranscriber` | = |  |
| `WhisperTranscriptionResult` | `WhisperRun` |  |

#### `InferenceModel/Asr/Whisper/Decoding/`

| Classe | Avant | Méthodes renommées |
|---|---|---|
| `AllowedTokenRanges` | `NextTokenZones` (`InferenceModel/Asr/Whisper/`) | wholeVocabulary → createWholeVocabulary |
| `ChosenToken` | `NextTokenDecision` (`InferenceModel/Asr/Whisper/`) |  |
| `DecodeStepBuffers` | `NextTokenStep` (`InferenceModel/Asr/Whisper/`) |  |
| `ForbiddenTokens` | déplacé de `InferenceModel/Asr/Whisper/` | suppressLookupFor → getSuppressedTokenLookup<br>beginSuppressLookupFor → getBeginSuppressedTokenLookup |
| `NextTokenRules` | `TokenRules` (`InferenceModel/Asr/Whisper/`) |  |
| `NextTokenScores` | `TokenScores` (`InferenceModel/Asr/Whisper/`) |  |
| `TimestampGrammarState` | `GrammarState` (`InferenceModel/Asr/Whisper/`) |  |
| `TimestampRules` | déplacé de `InferenceModel/Asr/Whisper/` | allowedRegions → getAllowedRanges<br>grammarStateFor → computeGrammarState |

#### `Exception/`

| Classe | Avant | Méthodes renommées |
|---|---|---|
| `SpeakerVectorExtractionException` | `SpeakerVectorExtractionError` (`InferenceModel/Speaker/`) |  |

#### `Pipeline/`

| Classe | Avant | Méthodes renommées |
|---|---|---|
| `Clock` | = |  |
| `PipelineTimings` | = |  |
| `SystemClock` | = |  |

#### `Pipeline/Orchestration/`

| Classe | Avant | Méthodes renommées |
|---|---|---|
| `EncounterProcessingStatus` | `QueueStatus` (`Pipeline/`) | derive → fromQueueItems<br>QueueStatusKind → EncounterProcessingStatusKind |
| `PipelineLifecycle` | déplacé de `Pipeline/` | wake → processNewEncounter |
| `PipelineWorker` | déplacé de `Pipeline/` |  |
| `ProcessingProfile` | déplacé de `Pipeline/` | now → transcribeNow |
| `StepGraph` | déplacé de `Pipeline/` |  |
| `StepInvalidator` | déplacé de `Pipeline/` |  |
| `StepQueue` | déplacé de `Pipeline/` |  |

#### `Pipeline/Steps/`

| Classe | Avant | Méthodes renommées |
|---|---|---|
| `AsrStep` | déplacé de `Pipeline/Step/` |  |
| `Step` | déplacé de `Pipeline/Step/` |  |
| `VadStep` | déplacé de `Pipeline/Step/` |  |
| `WindowingStep` | déplacé de `Pipeline/Step/` |  |

#### `Pipeline/Recording/`

| Classe | Avant | Méthodes renommées |
|---|---|---|
| `DecryptedSampleReader` | `RecordingSampleReader` (`Pipeline/`) |  |
| `HeldRecordingReader` | `EncounterRecordingReader` (`Pipeline/`) | readerFor → getReaderFor |

#### `Pipeline/Segmentation/`

| Classe | Avant | Méthodes renommées |
|---|---|---|
| `AudioCutter` | déplacé de `Pipeline/Cut/` |  |
| `AudioCutterPolicy` | déplacé de `Pipeline/Cut/` | frameScore → getFrameScore |
| `AudioPhrase` | déplacé de `Pipeline/Cut/` | closeForNextRun → closeForNextPhrase |
| `AudioPhraseSplitPoint` | déplacé de `Pipeline/Cut/` |  |
| `AudioPhraseVoiceLog` | déplacé de `Pipeline/Cut/` |  |
| `AudioPhraseWindow` | déplacé de `Pipeline/Cut/` |  |
| `AudioSegment` | déplacé de `Pipeline/Cut/` |  |
| `CutPhrase` | `AsrRunInput` (`Pipeline/Cut/`) |  |
| `CutPhraseBuilder` | `AsrRunInputBuilder` (`Pipeline/Cut/`) |  |
| `PreRoll` | déplacé de `Pipeline/Cut/` |  |
| `RecordingPhraseDetection` | `AsrInputPull` (`Pipeline/`) |  |
| `RecordingPhraseDetectionSource` | `AsrInputSource` (`Pipeline/`) | openPull → openDetection<br>pull → detectAll |
| `VadWindowFramer` | déplacé de `Pipeline/Cut/` |  |

#### `Pipeline/Diarization/`

| Classe | Avant | Méthodes renommées |
|---|---|---|
| `AttributedPhrase` | `PhraseSpeaker` (`Pipeline/Diarize/`) |  |
| `AttributedTimedText` | déplacé de `Pipeline/Diarize/` |  |
| `EncounterDiarizer` | déplacé de `Pipeline/Diarize/` |  |
| `EncounterDiarizerFactory` | déplacé de `Pipeline/Diarize/` |  |
| `SpeakerOverlap` | déplacé de `Pipeline/Diarize/` |  |
| `SpeakerTimeline` | déplacé de `Pipeline/Diarize/` |  |

#### `Pipeline/ComputeBudget/`

| Classe | Avant | Méthodes renommées |
|---|---|---|
| `ComputeBudget` | = |  |
| `DeviceStrainSlowdown` | `StrainDowngrade` |  |
| `DutyCyclePause` | `DutyPause` |  |
| `PaceRules` | = |  |
| `UnitProvisioner` | = |  |

#### `Pipeline/ComputeBudget/Data/`

| Classe | Avant | Méthodes renommées |
|---|---|---|
| `BudgetAnswer` | = |  |
| `ComputeTarget` | = |  |
| `Pace` | = |  |
| `PaceDecision` | = | run/wait/refuse → granted/deferred/refused<br>isRun/isWait/isRefuse → isGranted/isDeferred/isRefused<br>readWaitReason/readRefusedReason → getDeferredReason/getRefusedReason<br>PaceWaitCause → DeferralCause |
| `PaceSettings` | = |  |
| `StepNeeds` | = |  |
| `UnitReport` | = |  |

#### `Pipeline/ModelLoading/`

| Classe | Avant | Méthodes renommées |
|---|---|---|
| `AsrEngineFactory` | déplacé de `Pipeline/Step/` |  |
| `DocumentsWhisperEngineFactory` | `WhisperBenchEngineFactory` + `WhisperBenchAsrEngineFactory` |  |
| `ModelCache` | déplacé de `Pipeline/ComputeBudget/` |  |
| `ModelLoader` | interface sortie de `ModelCache.ts` |  |
| `RegistryModelLoader` | `RuntimeModelLoader` (`Pipeline/ModelLoader/`) |  |
| `ReservedModels` | déplacé de `Pipeline/ComputeBudget/` |  |

#### `Pipeline/DeviceState/`

| Classe | Avant | Méthodes renommées |
|---|---|---|
| `ChargingWait` | = |  |
| `DeviceMemory` | = |  |
| `DeviceState` | = |  |
| `DeviceStateReader` | = |  |
| `RecordingStatus` | = |  |
| `SystemDeviceStateReader` | = |  |
| `ThermalStatus` | = |  |
| `ThermalStatusMapper` | = | map → toThermalStatus |

## 4. Hors périmètre, signalé

- `src/Util/` contredit la règle « NO top-level utils » d'`AGENTS.md`.
- `src/Math/PcmSampleConverter` est de l'audio, pas des maths.
- `Spectrogram/MelSpectrogramExtractor.ts` et `MelSpectrogramModule.ts` contiennent chacun
  deux déclarations (contrat + implémentation native) : règle « une classe par fichier ».

## 5. Méthode

1. Un commit par dossier cible (déplacement + renommages ensemble), dans l'ordre du § 3.
2. Barrels (`index.ts`) mis à jour à chaque commit ; imports via les barrels de domaine.
3. Docs, tests, `docs/glossaire-asr.md`, glossaire audio et mots réservés d'`AGENTS.md`
   mis à jour dans le commit qui touche le nom.
4. `pnpm check` + `naming:check` + `naming:test` verts, `--stat` avant chaque commit.
5. Si un renommage paraît moins clair que l'existant, ou heurte un nom de plateforme, le
   signaler à F. au lieu de l'appliquer.
