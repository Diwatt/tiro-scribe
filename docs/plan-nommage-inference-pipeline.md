# Plan — nommage et arborescence de `InferenceModel/` et `Pipeline/`

Statut : plan de F., à appliquer après le lot E2E. Renommages et déplacements **purs**,
aucun changement de comportement. Doctrine habituelle (projet > TypeScript > Symfony).
Objectif : en lisant le nom d'un dossier, d'une classe ou d'une méthode, un développeur sait
ce que c'est sans ouvrir le fichier. La clarté prime sur la concision.

## 1. Principes

1. **Un mot = un sens** (glossaire à ajouter dans `AGENTS.md`) :
   **Step** = une étape du graphe du pipeline ; **Run** = le verbe exécuter (une méthode `run` d'un modèle
   reste `run`) ; **Profile** = le profil de traitement ; **InferenceModelRegistry** = ExecuTorch ; **Asr** = le contrat
   ASR générique ; **now** = l'heure ; **Model** = un modèle d'inférence chargé ;
   **Waiting** = une décision ou une réponse en attente (jamais « deferred ») ;
   **WaitingFor** = ce qu'on attend : le chargeur, la fraîcheur, la fin de séance ;
   **Processing** = la passe de la file sur les encounters (le mot « drain » est à éviter : jargon).
2. **Un dossier = une question**, nommée par un nom, jamais un verbe (`Cut/`,
   pas `Segmentation/`).
3. **Pas de fichiers en vrac** à la racine d'un domaine quand ils ont un sous-domaine.
4. **Pas de mots vides** (noise words) : `Detail`, `Info`, `Data`, `Manager`, `Helper`, `Util(s)`,
   `Handler`, `Processor`, `Hub`, `Misc`, `Common`, `Base`, plus `Collection`, `Type`, `Drain`.
   Nommer le rôle, pas la position (`EncounterScreen`, pas `EncounterDetailScreen` ;
   `AccountSuccessCallback`, pas `AccountSuccessHandler`). Un nom court qui reprend le
   sous-dossier est au contraire bon : `Installation/Installer`, `Installation/ConfigProvider`,
   `Installation/Downloader`, `Vad/Vad`. Gardé en warning par la règle ast-grep `no-noise-naming`
   (fixtures `rules-tests/no-noise-naming-test.yml`). Exemptions : le préfixe `Abstract` (convenu),
   les noms de tiers (`ErrorInfo` de React, `BaseTranslation`/`BaseLocale` de typesafe-i18n,
   généré `src/Api/generated`), et les classes natives imposées par la spec SecureRecorder
   (`KeyManager`, `PermissionManager`, `StreamDecryptionManager`, `EventHandler`).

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
│   ├── Vad/                                             Silero
│   ├── Pitch/                                     hauteur de voix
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
    ├── Step/                                 les étapes du graphe
    ├── Recording/                            lire l'enregistrement chiffré
    ├── Cut/                                  où couper l'audio
    ├── Diarize/                              qui parle
    ├── ComputeBudget/                        le téléphone peut-il se le permettre ?
    │   └── Data/
    ├── ModelLoading/                         charger et garder les modèles (ex-ModelLoader/)
    └── DeviceState/                          l'état du téléphone
```

Disparaissent : `InferenceModel/Model/` (chaque modèle rejoint sa capacité),
`InferenceModel/Download/`, `Pipeline/Segmentation/`, `Pipeline/Diarization/`, `Pipeline/Steps/`,
`Pipeline/ModelLoader/`, et les fichiers en vrac de `InferenceModel/` et `Pipeline/`.

## 3. Correspondance complète (classe par classe)

`=` : inchangé. « déplacé de » : même nom, nouveau dossier.

### Corrections du 21/11 (revue de F., déjà appliquées — font autorité sur les tableaux ci-dessous)

| Avant (lot § 3) | Après (21/11) |
|---|---|
| `InferenceModelConfigProvider` | `ConfigProvider` |
| `InferenceModelInstaller` | `Installer` |
| `ModelArtifactDownloader` | `Downloader` |
| `FileDownloader` | `HttpFileTransfer` |
| `SileroVadModel` / `SileroVadModelConfig` | `Vad` / `VadConfig` |
| `PitchModel` / `PitchModelConfig` | `Pitch` / `PitchConfig` |
| `SpeakerEmbeddingModel` / `SpeakerEmbeddingModelConfig` | `SpeakerId` / `SpeakerIdConfig` |
| `Vad.getSpeechProbability`, `Pitch.estimatePitch`, `SpeakerId.extractEmbedding` | les trois redeviennent `run` |
| `AsrEngineCapabilities` | `AsrEngineSpec` |
| `AsrEngineIdentity.getVersionStamp` | `getNameAndVersion` |
| `AllowedTokenRanges` / `createWholeVocabulary` | `AllowedNextTokens` / `allowAll` |
| `TimestampGrammarState` | `NextTokenRuleInput` |
| `DecodeStepBuffers` | `DecoderStepTensors` |
| `WhisperModel.cacheEncodedAudio` | `prepareDecoding` |
| `Pipeline/Steps/` | `Pipeline/Step/` |
| `Pipeline/Segmentation/` | `Pipeline/Cut/` |
| `Pipeline/Diarization/` | `Pipeline/Diarize/` |
| `DecryptedSampleReader` | `RecordingSampleReader` (retour au nom d'origine) |
| `HeldRecordingReader` | `RecordingReaderCache` |
| `RecordingPhraseDetectionSource` (`openDetection`, `detectAll`) | `RecordingCutter` (`open`, `cutAll`) |
| `RecordingPhraseDetection` | `ResumableRecordingCut` (`cutNextChunk`, `cutRemainder`) |
| `AttributedPhrase` / `AttributedTimedText` | `SpeakerLabeledPhrase` / `SpeakerLabeledText` |
| `DutyCyclePause` | `CooldownPause` |
| `DeviceStrainSlowdown` | `ThermalAndPowerSaverSlowdown` |
| `WaitReason.ThermalHeadroomStrained` | `ThermalHeadroomLow` |
| `AnswerKind.Deferred`, `isDeferred`, factory `deferred()` | `Waiting`, `isWaiting`, `waiting()` |
| `PaceDecisionKind.Run` / `Wait` / `Refuse` | `Granted` / `Waiting` / `Refused` |
| `DeferredReason`, `getDeferredReason` | `WaitReason`, `getWaitReason` |
| `DeferralCause (Charging, Cooling, Recording)` | `WaitingFor (Charging, Cooling, RecordingEnd)` |
| `UnitRunResult.Deferred` | `Waiting` |
| `ComputeBudget.deferOwedPause` | `waitOwedPause` |
| « deferred pass » | « background pass » |

Les valeurs string des enums du budget ne sont jamais persistées : `QueueItem.status` n'écrit que
`QueueItemStatus` (Pending / Running / Completed / Failed), les raisons ne servent que les logs.

#### `InferenceModel/`

| Classe | Avant | Méthodes renommées |
|---|---|---|
| `AbstractInferenceModel` | `AbstractInferenceModel` (`InferenceModel/Model/`) |  |
| `InferenceModel` | déplacé de `InferenceModel/Model/` |  |
| `InferenceModelRegistry` | `InferenceModelRegistry` |  |

#### `InferenceModel/Installation/`

| Classe | Avant | Méthodes renommées |
|---|---|---|
| `ActiveModelDownloads` | `ActiveModelDownloads` (`InferenceModel/Download/`) |  |
| `ChecksumVerifier` | déplacé de `InferenceModel/Download/` |  |
| `DownloadState` | extrait de `Type.ts` |  |
| `DownloadTask` | extrait de `Type.ts` |  |
| `FileDownloader` | déplacé de `InferenceModel/Download/` |  |
| `ConfigProvider` | `ConfigProvider` (`InferenceModel/`) |  |
| `Installer` | `InferenceModelInstaller` (`InferenceModel/`) |  |
| `ModelArtifact` | déplacé de `InferenceModel/Download/` |  |
| `ModelArtifactDownloader` | `ModelArtifactDownloader` (`InferenceModel/`) |  |
| `ModelArtifactStorage` | déplacé de `InferenceModel/Download/` |  |
| `ModelDownload` | `ModelDownload` (`InferenceModel/Download/`) |  |
| `ModelDownloadQueue` | `ModelDownloadQueue` (`InferenceModel/Download/`) |  |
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
| `Vad` | `SileroVadModel` (`InferenceModel/Model/`) |  |
| `VadConfig` | `SileroVadModelConfig` (`InferenceModel/Model/`) |  |

#### `InferenceModel/Pitch/`

| Classe | Avant | Méthodes renommées |
|---|---|---|
| `PitchEstimate` | déplacé de `InferenceModel/Model/` |  |
| `Pitch` | `PitchModel` (`InferenceModel/Model/`) |  |
| `PitchConfig` | `PitchModelConfig` (`InferenceModel/Model/`) |  |

#### `InferenceModel/SpeakerRecognition/`

| Classe | Avant | Méthodes renommées |
|---|---|---|
| `Biocode` | déplacé de `InferenceModel/Speaker/` |  |
| `BiocodeFactory` | déplacé de `InferenceModel/Speaker/` |  |
| `BiocodeGenerator` | `BiocodeGenerator` (`InferenceModel/Speaker/`) | processAudio → generateFromAudio<br>createFromSpeakerVector → generateFromSpeakerVector |
| `SpeakerId` | `SpeakerEmbeddingModel` (`InferenceModel/Model/`) |  |
| `SpeakerIdConfig` | `SpeakerEmbeddingModelConfig` (`InferenceModel/Model/`) |  |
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
| `AsrEngineSpec` | `AsrEngineCapabilities` (`InferenceModel/Asr/Contract/`) |  |
| `AsrEngineIdentity` | déplacé de `InferenceModel/Asr/Contract/` | getStamp → getVersionStamp |
| `AsrTranscription` | déplacé de `InferenceModel/Asr/Contract/` |  |
| `AsrTranscriptionOptions` | `AsrTranscriptionOptions` (`InferenceModel/Asr/Contract/`) |  |
| `AsrTranscriptionReport` | `AsrTranscriptionReport` (`InferenceModel/Asr/Contract/`) |  |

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
| `ParakeetRunResult` | `ParakeetRunResult` (`InferenceModel/Model/`) |  |
| `TdtGreedyDecoder` | = |  |
| `TdtGreedyDecoderOptions` | = |  |

#### `InferenceModel/Asr/Whisper/`

| Classe | Avant | Méthodes renommées |
|---|---|---|
| `WhisperEngine` | = |  |
| `WhisperModel` | = | memorizeAudio → cacheEncodedAudio<br>scoreNextTokens → computeNextTokenScores |
| `WhisperModelSettings` | = | languageId → getLanguageTokenId<br>transcribePrompt → buildTranscribePrompt |
| `WhisperTokenDecoder` | `WhisperTokenDecoder` |  |
| `WhisperTranscriber` | = |  |
| `WhisperTranscriptionResult` | `WhisperTranscriptionResult` |  |

#### `InferenceModel/Asr/Whisper/Decoding/`

| Classe | Avant | Méthodes renommées |
|---|---|---|
| `AllowedNextTokens` | `AllowedTokenRanges` (`InferenceModel/Asr/Whisper/`) | createWholeVocabulary → allowAll |
| `ChosenToken` | `ChosenToken` (`InferenceModel/Asr/Whisper/`) |  |
| `DecoderStepTensors` | `DecodeStepBuffers` (`InferenceModel/Asr/Whisper/`) |  |
| `ForbiddenTokens` | déplacé de `InferenceModel/Asr/Whisper/` | suppressLookupFor → getSuppressedTokenLookup<br>beginSuppressLookupFor → getBeginSuppressedTokenLookup |
| `NextTokenRules` | `NextTokenRules` (`InferenceModel/Asr/Whisper/`) |  |
| `NextTokenScores` | `NextTokenScores` (`InferenceModel/Asr/Whisper/`) |  |
| `NextTokenRuleInput` | `TimestampGrammarState` (`InferenceModel/Asr/Whisper/`) |  |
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
| `EncounterProcessingStatus` | `EncounterProcessingStatus` (`Pipeline/`) | derive → fromQueueItems<br>EncounterProcessingStatusKind → EncounterProcessingStatusKind |
| `PipelineLifecycle` | déplacé de `Pipeline/` | wake → processNewEncounter |
| `PipelineWorker` | déplacé de `Pipeline/` |  |
| `ProcessingProfile` | déplacé de `Pipeline/` | now → transcribeNow |
| `StepGraph` | déplacé de `Pipeline/` |  |
| `StepInvalidator` | déplacé de `Pipeline/` |  |
| `StepQueue` | déplacé de `Pipeline/` |  |

#### `Pipeline/Step/`

| Classe | Avant | Méthodes renommées |
|---|---|---|
| `AsrStep` | déplacé de `Pipeline/Step/` |  |
| `Step` | déplacé de `Pipeline/Step/` |  |
| `VadStep` | déplacé de `Pipeline/Step/` |  |
| `WindowingStep` | déplacé de `Pipeline/Step/` |  |

#### `Pipeline/Recording/`

| Classe | Avant | Méthodes renommées |
|---|---|---|
| `RecordingSampleReader` | `RecordingSampleReader` — revenu au nom d'origine (un temps `DecryptedSampleReader`) |  |
| `RecordingReaderCache` | `EncounterRecordingReader` (`Pipeline/`) | readerFor → getReaderFor |

#### `Pipeline/Cut/`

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
| `RecordingPhraseDetection` → `ResumableRecordingCut` (`pullChunk` → `cutNextChunk`, `flushTail` → `cutRemainder`) | `AsrInputPull` (`Pipeline/`) |  |
| `RecordingCutter` | `AsrInputSource` (`Pipeline/`) | openPull → open<br>pull → cutAll |
| `VadWindowFramer` | déplacé de `Pipeline/Cut/` |  |

#### `Pipeline/Diarize/`

| Classe | Avant | Méthodes renommées |
|---|---|---|
| `SpeakerLabeledPhrase` | `PhraseSpeaker` (`Pipeline/Diarize/`) |  |
| `SpeakerLabeledText` | déplacé de `Pipeline/Diarize/` |  |
| `EncounterDiarizer` | déplacé de `Pipeline/Diarize/` |  |
| `EncounterDiarizerFactory` | déplacé de `Pipeline/Diarize/` |  |
| `SpeakerOverlap` | déplacé de `Pipeline/Diarize/` |  |
| `SpeakerTimeline` | déplacé de `Pipeline/Diarize/` |  |

#### `Pipeline/ComputeBudget/`

| Classe | Avant | Méthodes renommées |
|---|---|---|
| `ComputeBudget` | = |  |
| `ThermalAndPowerSaverSlowdown` | `StrainDowngrade` |  |
| `CooldownPause` | `DutyPause` |  |
| `PaceRules` | = |  |
| `UnitProvisioner` | = |  |

#### `Pipeline/ComputeBudget/Data/`

| Classe | Avant | Méthodes renommées |
|---|---|---|
| `BudgetAnswer` | = |  |
| `ComputeTarget` | = |  |
| `Pace` | = |  |
| `PaceDecision` | = | run/wait/refuse → granted/waiting/refused<br>isRun/isWait/isRefuse → isGranted/isWaiting/isRefused<br>getDeferredReason → getWaitReason<br>PaceWaitCause → WaitingFor (Charging, Cooling, RecordingEnd) |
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
