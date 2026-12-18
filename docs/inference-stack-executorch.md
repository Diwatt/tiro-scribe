# La stack d'inférence expliquée (ExecuTorch)

> **Mis à jour le 10/12/2026.** Doc de pilotage projet (français, hors code). Les docs
> vivant dans les dossiers de code (`src/**`, `tests/**`…) sont en anglais — cf. règle
> Language de `AGENTS.md`.
>
> Ce document explique, sans prérequis en machine learning, comment l'app fait tourner
> ses modèles **entièrement sur le téléphone**. L'architecture de référence est
> `docs/app_design_architecture.md` ; la roadmap `docs/V1_ROADMAP.md`.

---

## 1. Le pipeline, de bout en bout

Rappel produit : **rien ne sort du téléphone**, et **le traitement lourd est différé**.
Pendant la séance, l'app chiffre l'audio et fait tourner deux consommateurs légers
(Silero VAD et le STT natif de l'OS). Le reste (Whisper, diarisation, prosodie, LLM,
embeddings) tourne après la séance, sous `Throttle`.

```
Séance enregistrée
   │
   ├──► audio chiffré sur disque (.dat, AES-256-GCM, blocs ~16 KB)
   │
   ├──► Silero VAD live ─────────────► spoken_phrases
   │
   └──► STT natif OS (hors ModelCache) ► speech_track_statements
                    │
                    ▼
        Déchiffrement en RAM (jamais de PCM sur le disque)
                    │
                    ▼
        Découpage en fenêtres de parole (règles v3, zéro perte)
                    │
          ┌─────────┴─────────┐
          ▼                   ▼
      Whisper (ASR)       CAM++ (locuteur)
          │                   │
          └─────────┬─────────┘
                    ▼
        Attribution thérapeute / patient
                    │
                    ▼
      CREPE + DSP (prosodie) ──► ProsodyMetrics par tour
                    │
                    ▼
        Destruction de l'audio chiffré
                    │
                    ▼
      LLM (arbitrage J4) ──► LLM (résumé J6) ──► embedding (J6)
```

Chaque capability (`vad`, `pitch`, `speaker_id`, `asr`, `llm`, `embedding`) télécharge son
propre bundle et tourne sur ses propres programmes. Aucune capability n'est nommée
d'après un modèle dans le code applicatif.

---

## 2. Le vocabulaire ML, traduit

| Terme | Ce que ça veut dire, concrètement |
|---|---|
| **Modèle** | Un réseau de neurones entraîné : un sac de poids (nombres) + une architecture. Exécuter le modèle = des multiplications de matrices sur vos données. |
| **Inférence** | Utiliser un modèle entraîné pour produire un résultat (un texte, un vecteur). Opposé à l'entraînement, qui ne se fait pas sur le téléphone. |
| **Échantillon (sample)** | Une mesure de pression acoustique. 16 000 par seconde, un `Float32` entre -1 et 1 chacun. |
| **Frame** | Une petite fenêtre d'audio (ex. 25 ms) sur laquelle on calcule des features. L'audio est traité frame par frame, en avançant par pas (hop) de 10 ms. |
| **Spectrogramme mel / fbank** | La « recette » qui transforme de l'audio brut en tableau de nombres exploitables : découpage en frames → Fourier → regroupement en bandes de fréquences imitant l'oreille humaine (échelle *mel*) → logarithme. |
| **Front-end** | Tout ce qui précède le réseau de neurones : ici, le calcul du spectrogramme mel. « Front-end **figé** » = les mêmes paramètres que pendant l'entraînement, sans dimension dynamique. Voir § 5 : c'est une exigence de correction, pas une optimisation. |
| **Embedding** | Un vecteur de nombres qui résume une entrée. L'embedding d'un segment de voix = « signature » du locuteur ; l'embedding d'un texte = son sens pour la recherche. |
| **Cosinus** | Mesure de ressemblance entre deux vecteurs : 1 = identiques (même direction), 0 = sans rapport. Utilisé pour comparer des embeddings et des biocodes. |
| **Attention / Transformer** | Mécanisme clé des modèles modernes : chaque position d'une séquence « regarde » toutes les autres pour se contextualiser. Whisper et le LLM sont des Transformers. |
| **Encodeur / décodeur** | L'encodeur transforme l'audio en représentations ; le décodeur produit le texte token par token. |
| **Token** | Un morceau de mot ou de texte. Le tokenizer fait la correspondance texte ↔ identifiants numériques. |
| **Quantization** | Stocker les poids sur moins de bits (int8/int4 au lieu de float32) : modèle plus petit et plus rapide, perte de précision minime. Détail de l'export, transparent pour le code d'exécution. |
| **WER (Word Error Rate)** | % de mots mal transcrits. Plus bas = mieux. Le métrique principal pour comparer deux modèles d'ASR. |
| **RTF (Real-Time Factor)** | Temps de calcul ÷ durée de l'audio. RTF 0,2 = transcrire 1 h d'audio prend 12 min. Plus bas = mieux. |
| **PLE** | *Per-Layer Embeddings* (Gemma 4 E2B) : tables d'embeddings par couche, ~2,8 B de paramètres et ~2,4–3,0 Go de RAM. C'est ce qui rend E2B lourd sur 4 Go. |

---

## 3. Qu'est-ce qu'un fichier `.pte` ?

Un **`.pte`** est un programme PyTorch **compilé et figé** pour ExecuTorch, le runtime
mobile de PyTorch. Trois idées à retenir :

1. **C'est un programme, pas un fichier de données.** Il contient les poids ET la
   structure du calcul. On le charge, on appelle ses **méthodes**, on récupère des
   tenseurs.
2. **Il embarque son schéma.** Le programme déclare ses entrées et sorties : pour chaque
   paramètre, un type (`float32`, `int64`…) et une forme, dont chaque dimension est
   **constante**, une **plage** (`range`) ou une **énumération**. Notre runtime lit ce
   schéma (validé par Zod à la frontière) pour **pré-allouer les tenseurs de sortie avant
   l'exécution**.
3. **Les dimensions de sortie doivent être constantes.** Notre runtime refuse une sortie
   `range`/`enum` : sans taille exacte, impossible de pré-allouer. C'est pourquoi nos
   exports figent les formes.

Contraintes pratiques du natif, déjà gérées dans le code :

- le loader natif n'accepte que des **chemins bare** (`/path/to/model.pte`), jamais
  d'URI `file://` — `ExecuTorchRuntime.toModelPath` retire le préfixe ;
- l'exécution est **synchrone** (blocante, via JSI), le chargement est async ;
- un fichier `.pte` peut contenir **plusieurs méthodes** — le schéma est une map
  `nom de méthode → { inputs, outputs }`.

---

## 4. Whisper : comment un fichier audio devient du texte

`Whisper` / `WhisperTranscriber` orchestrent le pipeline ASR. Étapes, en simplifié :

```
PCM 16 kHz (une fenêtre d'au plus 30 s)
   │
   ▼  front-end log-mel (mêmes paramètres que l'entraînement)
spectrogramme mel
   │
   ▼  encodeur (Transformer, .pte)
représentations audio
   │
   ▼  décodeur autorégressif (.pte), token par token
ids de tokens ──► tokenizer Whisper
   │
   ▼
Texte + timings de mots
```

Notes :

- **Fenêtre figée** : `Asr.MAX_AUDIO_MS` (30 s pour turbo). Une fenêtre fixe simplifie
  tout (shapes constantes, pré-allocation), au prix d'un peu de padding sur les segments
  courts.
- **Langue imposée** : le contrat `AsrEngine.transcribe(audio, { language })` prend une
  langue obligatoire ; la détection libre a été écartée (elle faisait basculer Parakeet
  FR→EN). Langue par défaut sur le `Therapist`, surcharge par séance.
- **Exécution asynchrone** : l'encodeur et chaque pas du décodeur tournent via
  `executeAsync` C++ exposé sur `Model` (notre patch `react-native-executorch`) : un worker
  natif persistant unique exécute le `.pte` hors thread JS, et la `Promise` se résout via
  le `CallInvoker` du thread JS. Le thread JS reste réactif pendant toute la transcription,
  y compris l'encodeur (~8 s/segment), sans worklet.
- **Timings** : Whisper fournit des timings de mots ; ils alimentent la collation et les
  marqueurs de rythme (J5). Ils ne sont jamais réécrits par les pistes natives.
- **Modèle** : `whisper-large-v3-turbo`, `int8` `8da8w-v2` sur ≥ 6 Go, `int4` `8da4w`
  (~500–700 Mo) sur 4 Go. Toute variante quantifiée est mesurée sur les fixtures du
  domaine et le runtime cible avant intégration.

---

## 5. CAM++ : comment un audio devient une signature de locuteur

`SpeakerId` / `SpeakerEmbeddingModel` est le pendant simple du pipeline ASR :
**un** programme, **une** sortie.

```
PCM 16 kHz (fenêtre figée de 500 frames mel ≈ 5 s)
   │
   ▼  SpeakerMelSpectrogramExtractor (fbank 80 natif, 25/10 ms, mean-norm par bande)
80 bandes × 500 frames
   │
   ▼  programme « encoder » (CAM++, .pte)
vecteur de 512 nombres = embedding du locuteur
   │
   ▼  normalisation (longueur 1) dans SpeakerVector
   │
   ▼  projection par la matrice secrète du thérapeute (BiocodeFactory)
Biocode (vecteur projeté, non ré-identifiable sans la matrice)
```

Pourquoi une projection ? L'embedding brut CAM++ est ré-identifiable. En le multipliant
par une matrice dérivée du secret du thérapeute, on obtient un **biocode** : anonyme pour
tout le monde, mais qui conserve la propriété utile — deux enregistrements du même
locuteur restent proches (`Biocode.similarityTo`, cosinus, seuil de match 0,40, calibré
sur les fixtures). C'est le mécanisme qui permet le matching multi-séances **sans**
stocker de données biométriques exploitables.

---

## 6. Silero, CREPE et DSP

- **Silero VAD v5** : petit modèle qui répond « y a-t-il de la parole dans ce morceau ? ».
  Fenêtre 576 samples (64 de contexte + 512), état récurrent `[2,1,128]`. Il tourne
  **en live** pendant la capture (`LivePhraseCutter`) et en repli offline (`VadStep`).
- **CREPE tiny** (capability `pitch`) : estime F0 et la confiance de voisement par frame.
  Entrée figée `[1,1024]`, 360 bins, `min_frequency_hz: 31,7`. Export validé (cos ≈ 1,0
  desktop vs ExecuTorch, 0,35 % d'erreur sur tones). Il alimente J5 (prosodie) et le
  renfort diarisation.
- **DSP léger** (sans modèle ML) : RMS, ratio voisé/non-voisé, pauses, latence. Calculé
  sur le PCM avant la destruction de l'audio, persisté par tour dans J5.

---

## 7. LLM et embeddings

- **LLM** (capability `llm`) : `react-native-executorch` 1.0.0 expose une API
  **impérative** hors React : `createLLMRunner(modelPath, tokenizerPath)` →
  `prefill()`, `generate()`, `dispose()`. Le hook `useLLM` reste pour la DevConsole.
  Paliers : Gemma 4 E2B sur ≥ 6–8 Go ; Qwen 3 1.7B ou LFM 2.5 1.2B sur 4 Go.
- **Embedding** (capability `embedding`) : `createTextEmbedder({ modelPath,
  tokenizerPath, defaultPrompt })`. Le runner tokenise à la longueur exacte, sans
  padding, `attention_mask` à 1 ; le pooling et la normalisation sont intégrés au
  `.pte`. Utilisé par J6 pour la recherche sémantique.
- **Aucun autre runtime** : ni LiteRT-LM, ni llama.cpp, ni ONNX Runtime. Le STT natif de
  l'OS est un service système, hors `ModelCache`.

---

## 8. `ModelCache`, catalogue et téléchargements

- **Catalogue local** : `Documents/models/catalog/`, une entrée JSON versionnée par
  capability et langue (`CatalogCache`). `ModelConfigResolver` résout une capability en
  config ; le réseau n'est consulté que si l'entrée locale manque.
- **Intégrité** : `ModelIntegrity` vérifie les hashes après un échec de chargement ;
  `Downloader` répare un bundle corrompu (efface puis re-télécharge).
- **Réseau** : `DownloadNetworkAuthorizer` — téléchargement libre en non-facturé, accord
  explicite en cellulaire, jamais hors ligne. Le catalogue lui-même ne demande qu'un lien.
- **Cycle de vie** : `ModelCache.freeExcept` libère tout modèle non demandé avant un job ;
  `JobResourcePreparer` vérifie la RAM et le Throttle avant chargement. Les modèles
  lourds (`asr`, `llm`) ne cohabitent jamais.
- **Onboarding** : seules les capabilities nécessaires au premier usage sont proposées ;
  `llm` et `embedding` se téléchargent plus tard, adaptés au palier RAM.

---

## 9. Cartographie du code

### Couche ExecuTorch (`src/InferenceModel/ExecuTorch/`)

| Classe | Rôle |
|---|---|
| `ExecuTorchProgramSchema` | Frontière Zod : parse le JSON de schéma livré par le natif. |
| `ExecuTorchDimension` | Une dimension de tenseur (constante / plage / énum) + gardes. |
| `ExecuTorchParameter` | Une entrée ou sortie déclarée. |
| `ExecuTorchProgram` | Un `.pte` chargé : chemin, schéma validé, points d'entrée. |
| `ExecuTorchRunInput` | Une entrée prête à exécuter : données + shape, validées. |
| `ExecuTorchRuntime` | Façade : `load()` (chemin bare), `run()` (pré-alloue, exécute, libère). |
| `ReactNativeExecuTorchBackend` | Le seul point de contact avec `react-native-executorch` (import dynamique). |

### Couche modèles (`src/InferenceModel/`)

| Dossier | Contenu |
|---|---|
| `Asr/` | `Whisper`, `WhisperTranscriber`, front-end mel, tokenizer, décodage. |
| `Vad/` | `Vad` (Silero v5), framing 576 samples, état récurrent. |
| `Pitch/` | `Pitch` (CREPE), `PitchConfig`. |
| `SpeakerRecognition/` | `SpeakerId`, `SpeakerEmbeddingModel`, `SpeakerVector`, `Biocode`. |
| `Installation/` | `Installer`, `Downloader`, `CatalogCache`, `ModelConfigResolver`, `ModelIntegrity`, `DownloadNetworkAuthorizer`. |
| `ModelCache` (`src/Pipeline/ModelLoading/`) | Le cycle de vie des modèles lourds, `freeExcept`. |

### Pipeline (`src/Pipeline/`)

| Dossier | Contenu |
|---|---|
| `Orchestration/` | `PipelineLifecycle`, `PipelineWorker`, `StepGraph`, queue. |
| `Step/` | `VadStep`, `SegmentingStep`, `AsrStep`, `SpeakerAttributionStep`. |
| `Live/` | `LivePcmPump`, `LivePhraseCutter`, `LiveSpeechTrackWriter`. |
| `Cut/` | Découpage VAD, `AudioPhrase`, `CutPhrase`, `AudioCutterPolicy`. |
| `Diarize/` | `EncounterDiarizer`, `VoiceRecognizer`. |
| `Collation/` | `TranscriptCollator`, `EncounterCollator`, `TrackStatementReader`. |
| `Throttle/` | `Throttle`, `PacePolicy`, `JobResourcePreparer`, `DeviceStrainMonitor`. |
| `ModelLoading/` | `ModelCache`, `ReservedModels`. |
| `Recording/` | Lecture chiffrée, reprise. |

---

## 10. Fil conducteur : l'ajout d'un nouveau modèle

1. Exporter le modèle en `.pte` avec **toutes les dimensions constantes** et un front-end
   figé (mêmes paramètres que l'entraînement).
2. Déclarer le bundle dans le catalogue (rôles génériques : `encoder`, `config`, …),
   l'héberger, noter son checksum.
3. Écrire une classe pipeline dans `src/InferenceModel/` (hériter du contrat commun,
   fenêtres figées par constantes de classe, artefacts validés par Zod).
4. L'enregistrer dans la factory de la capability.
5. Bench RTF/WER/RAM sur device avant de le rendre par défaut — un modèle n'est « mieux »
   que mesuré sur un appareil réel, jamais sur le papier.
