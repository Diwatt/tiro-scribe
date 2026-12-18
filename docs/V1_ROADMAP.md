# Roadmap V1 — J4, J5, J6 et transverse

> **Mis à jour le 10/12/2026.** Document de pilotage de la V1. Les tâches ouvertes
> restent dans `TODO.md` ; les mesures J1-J3 dans `docs/LIVE_PIPELINE.md` ; les
> invariants d'architecture dans `docs/app_design_architecture.md`. Spécifications
> détaillées : `docs/plan-prosodie-j5.md` (J5), `docs/EMBEDDINGS.md` (J6),
> `docs/COOLING.md` et `docs/plan-compute-budget.md` (Throttle).

Conventions : **[VÉRIFIÉ]** = mesuré ou présent dans le code · **[CIBLE]** = décision
de conception à implémenter · **[À MESURER]** = hypothèse à trancher par bench.

---

## 1. Acquis (fait et validé)

| Lot | Contenu | Preuve |
|---|---|---|
| **A1 — collation** | `TranscriptCollator`, `WordAligner`, `WordBreaker`, `CollationDeltaFormatter` : chaque piste native est comparée au texte de référence, jamais réécrite. | Tests Jest ; `src/Pipeline/Collation/README.md`. |
| **A2 — persistance des pistes** | `speech_track_statements` (une ligne par énoncé finalisé), `SpeechTrackStatementRepository`, `TrackStatementReader` qui replace l'horloge moteur sur la timeline de séance. | Entité et repository existants ; colonne `originMs`. |
| **B1 — PCM live** | `installSyntheticMicrophone` ×1, `LivePcmPump`, `modules/on-device-speech` iOS/Android sans dérive d'horloge. | Pixel 10a, cadence ×1 **+0,9 %** (J1). |
| **B2 — consommateurs live** | `LivePhraseCutter` (Silero VAD → `spoken_phrases`) et `LiveSpeechTrackWriter` (SODA Android 34+, `SpeechTranscriber` iOS 26+) ; `Container.factory`, locale région-qualifiée, export DevConsole. | Pixel 10a ; matrice J3.1 dans `LIVE_PIPELINE.md` § 5. |
| **Lot B — offline-first** | Catalogue local `Documents/models/catalog/` (`CatalogCache`, `ModelConfigResolver`, `ModelIntegrity`, `Downloader`) ; pipeline VAD + SODA + Whisper + diarisation + attribution + destruction audio. | Run complet **100 % mode avion** sur Pixel 10a. |
| **Collation branchée** | `EncounterCollator` calcule la collation et le delta J4 à la demande sur les tours attribués + `speech_track_statements`. Pas de `StepKey.Collation`, pas de table redondante. | `EncounterExport` DevConsole ; `src/Pipeline/Collation/`. |

---

## 2. Invariants techniques

### 2.1 Un seul runtime ML

**100 % `react-native-executorch` (RNE), version 1.0.0.** Aucun autre runtime LLM/ML :
ni LiteRT-LM, ni llama.cpp, ni ONNX Runtime, ni Vulkan en 0.11.x.

Exception explicite : le STT natif de l'OS (`SpeechTranscriber` / SODA) est un
**service système**, pas un runtime que nous chargeons. Il tourne hors `ModelCache`,
n'entre jamais dans `freeExcept` et ne s'empile pas avec Whisper ou le LLM.

### 2.2 Capabilities génériques et paliers matériels

Les capabilities du catalogue restent **génériques** : `vad`, `pitch`, `speaker_id`,
`asr`, `llm`, `embedding`. Jamais `whisper`, `gemma` ou un nom de fichier dans le code
applicatif : le catalogue sert le modèle adapté au palier du téléphone.

| Palier | `asr` | `llm` | `pitch` / `embedding` |
|---|---|---|---|
| **≥ 6–8 Go de RAM** (Pixel 10a, iPhone 13 Pro / 15+) | `whisper-large-v3-turbo`, `int8` ou `int4` `8da4w` | **Gemma 4 E2B** : XNNPACK `8da4w` (Android), MLX `int4` (iOS). Éviter Vulkan en 0.11.x. | CREPE et embedding identiques en précision aux deux paliers. |
| **4 Go de RAM** (plancher iPhone SE 3 / Android 4 Go) | `whisper-large-v3-turbo` **`int4` `8da4w`** (~500–700 Mo), plutôt que `whisper-small` int8 (chute WER trop forte en français spontané). | **Pas de Gemma 4 E2B.** Modèle sans PLE dans RNE : **Qwen 3 1.7B `int4`**, repli **LFM 2.5 1.2B**. Gemma 3 1B n'est pas au catalogue RNE 1.0.0 : il exigerait un export maison. Seulement si la barre qualité / zéro faux flip passe sur `podcast_16k` ; sinon dégradation gracieuse (arbitrage J4 désactivé, résumés factuels stricts). | Idem : empreinte minuscule, **100 % identiques** en précision. |

**Contrainte 4 Go** : ~2,0–2,3 Go réellement utilisables avant `jetsam` (iOS) / `lmkd`
(Android). C'est ce plafond, pas la RAM annoncée, qui décide du palier.

**Contrainte Gemma 4 E2B** : ~2,8 B de tables PLE (~2,4–3,0 Go) et limite de prefill
**512 tokens** sur la plupart des exports communautaires. Pour tenir des prompts de
2 000–3 000 tokens dans un contexte de 4 096, prévoir si nécessaire **notre propre
export `.pte`** : TorchAO `8da4w` + `emb4` côté Android, MLX `int4` côté iOS.

### 2.3 Accélération Android

Il n'existe **aucun équivalent universel à Core ML / ANE** : QNN est limité aux
Snapdragon, Vulkan est fragile sur un décodeur autorégressif. La cible réaliste Android
est **CPU XNNPACK + Arm KleidiAI + quantification `int4` (`8da4w`)**, compensée par le
découpage Silero VAD et l'exécution différée en arrière-plan. Ne pas promettre de NPU
générique.

### 2.4 Zéro empilement RAM

Exécution strictement séquentielle : `ModelCache.freeExcept` et `JobResourcePreparer`
décident qui vit. Les modèles lourds (`asr`, `llm`) **ne cohabitent jamais**. Un seul
job tient une réservation Throttle complète ; les steps LLM de J4 et J6 partagent la
même réservation pour éviter un rechargement.

### 2.5 Sécurité et confidentialité

- 100 % on-device ; aucune donnée de séance ne sort du téléphone.
- Audio chiffré AES-256-GCM par blocs, déchiffré en RAM, puis détruit définitivement
  par `AudioDestroyer`.
- SQLCipher pour **toutes** les métriques, transcriptions, résumés et vecteurs.
- Zéro PII dans les logs : identifiants d'état et compteurs uniquement.

---

## 3. Ordre canonique du pipeline post-séance

L'ordre ci-dessous remplace le graphe J1-J3 de `LIVE_PIPELINE.md` § 2.

| # | Étape | Mode | Production | Modèle / note |
|---|---|---|---|---|
| 1 | **Capture live** (`record`) | live | audio `.dat` chiffré, `spoken_phrases`, `speech_track_statements` | Silero VAD live + STT OS **hors `ModelCache`** |
| 2 | **`VadStep`** (rattrapage) → **`SegmentingStep`** | différé / dosé | carte complétée, fenêtres ASR | le VAD live a déjà couvert le nominal |
| 3 | **`AsrStep`** | `asr` seul | `Transcription.speechTurns` | Whisper, puis **libération** de l'ASR |
| 4 | **Diarisation + `SpeakerAttributionStep`** | `speaker_id` | labels thérapeute/patient, confiance, `PatientMatcher` | CAM++, empreinte patient, métriques de confiance |
| 5 | **`ProsodyStep` (J5)** | `pitch` + DSP | `ProsodyMetrics` **par tour/segment** | CREPE + DSP léger sur PCM |
| 6 | **`AudioDestroyer`** (acteur, pas un `StepKey`) | — | audio chiffré détruit définitivement | **impérativement après `ProsodyStep`** ; déclencheur à déplacer (aujourd'hui : tous les items terminés) |
| 7 | ~~`SpeakerArbitrationStep` (J4)~~ **supprimé** | — | — | L'arbitrage LLM a été retiré (`601bdcfe`) : les tours longs sont re-labellisés par la passe hybride CAM++ de `SpeakerAttributionStep` (tours ≥ 1 200 ms, **90,1 %** sur `podcast_16k`, +22 / −0). |
| 8 | **`EncounterSummaryStep` (J6)** | `llm` seul (`freeExcept([])`) | résumé Map-Reduce par blocs (~2 400 tokens de prompt, 10 min en borne haute), persisté | dépend de `speaker-attribution` ; plus de réservation partagée avec l'étape 7 |
| 9 | **`EmbeddingIndexStep` (J6)** | `embedding` | tours/blocs découpés et indexés dans SQLCipher | ~100–200 Mo |

**Conséquences à acter** :

- La destruction de l'audio n'est plus « la dernière étape du graphe » : elle est la
  **dernière étape qui a besoin de l'audio**. Aucun step après elle ne doit relire le
  PCM.
- `ProsodyStep` dépend des labels de `SpeakerAttributionStep` : c'est ce qui permet des
  métriques **par tour patient**. Le recalcul après correction manuelle d'un locuteur
  doit donc se faire **depuis les métriques persistées par tour**, sans audio.
- Les clés `encounter-summary` et `embedding-index` sont à ajouter à `StepKey` ; aucune
  migration n'est nécessaire (valeurs texte). `StepKey.Prosody` est branchée : `ProsodyStep` tourne dans le graphe (J5
  implémenté). `speaker-arbitration` n'existe plus.
- `AudioDestroyer` existe déjà, mais son déclencheur actuel attend que **tous** les items de
  la file soient terminés. Il doit être déplacé pour se déclencher **dès la fin de
  `prosody`**, sans attendre les steps LLM.

---

## 4. J4 — Socle LLM ExecuTorch et arbitrage des locuteurs

### J4.0 — Runtime & bench

- Encapsuler l'API **impérative** de RNE, hors hook React :
  `createLLMRunner(modelPath, tokenizerPath)` → `prefill()`, `generate()`, `dispose()`
  (`LLMRunner`, RNE 1.0.0). Le hook `useLLM` reste réservé à la DevConsole.
- Intégrer `load` / `generate` / `unload` à `ModelCache` et `freeExcept` : le LLM est
  une capability `llm`, jamais chargée à l'onboarding.
- Banc DevConsole sur Pixel 10a : temps de chargement, RAM/PSS **avant / pic / après
  `dispose()`**, tok/s prefill et decode sur un prompt court **et** sur un prompt
  réaliste de 2 000–3 000 tokens. Ce second point tranche le besoin d'un export `.pte`
  maison.

### J4.1 — Entrées pures

- Persister `speakerPurity`, `speakerReliability` et `wardMargin` en champs optionnels
  dans le JSON `SpeechTurn` (rétrocompatible, aucune migration de colonne).
- Construire `ArbitrationRequest` + une fenêtre de dialogue bornée, **testable sans
  modèle** : entrées, ordre, taille, refus des tours hors fenêtre.

### J4.2 / J4.3 — abandonné : pivot acoustique (11/12/2026)

- **Arbitrage LLM supprimé** (`601bdcfe`) : sur la vérité humaine v2, Qwen 3 1.7B et
  Gemma 4 E2B échouent pareil sur les tours mono-faux (0/8, 0/4) ; `pyannote/segmentation-3.0`
  testé sur ses quatre usages n'apporte aucun gain → pas d'export ExecuTorch.
- **Retenu** : passe hybride CAM++ déterministe (`HybridSpeakerPass`) dans
  `SpeakerAttributionStep`, tours longs ≥ 1 200 ms. 80,6 % → 89,7 % sur le banc, puis
  **90,1 % en production** sur `podcast_16k` (209/232, +22 / −0, cosinus centroïde 0,8082,
  23 tours re-labellisés).
- Ce qui sert J6 : `LlmRunner` (API impérative), `LlmChatTemplate`, `scripts/LlmBench/`.
  Le reste (`src/Pipeline/LlmArbitration/*`, `SpeakerArbitrationStep`) est supprimé.
- Erreurs restantes au 11/12 : 23, dont 17 sous 1 200 ms (volontairement non traités) et
  6 au-dessus — matière d'un futur lot, pas d'un jalon.

---

## 5. J5 — Prosodie et psychiatrie computationnelle

Spécification complète : `docs/plan-prosodie-j5.md`.

**Statut (18/12/2026)** : J5 est implémenté — `ProsodyStep` mesure pitch, articulation
et pauses par tour, la comparaison à l'habitude et l'onglet Voix sont en place. Restent
ouverts : les écarts suivis dans `docs/prosody-missing.md` (§2–§8) et les lots 2/4 de la
refonte J5.2-R (simulation d'habitude, banc split-half — `docs/archive/plan_de_refonte_prosodie_baseline_j5_2_r.md`).

- **Positionnement clinique strict** : aide à l'observation, marqueurs acoustiques et
  temporels objectifs ; **aucun diagnostic ni étiquetage psychiatrique automatisé**.
- **Longitudinal** : chaque séance est comparée à la **ligne de base du patient**
  (`PatientMatcher`, historique multi-séances), jamais à une valeur absolue isolée.
- **Trois familles** : mélodie/hauteur (CREPE), rythme et latence (VAD + timings de
  mots), dynamique et qualité vocale (DSP léger).
- **Invariant données** : `ProsodyMetrics` calculé **avant `AudioDestroyer`** et
  persisté **par tour/segment**, pour recalculer les agrégats après correction manuelle
  de locuteur sans audio.

---

## 6. J6 — Mémoire clinique, RAG local et synthèse

Spécification complète : `docs/EMBEDDINGS.md`. Résumé :

- **Quatre usages** : recherche sémantique multi-séances, synthèse longitudinale,
  résumé structuré de séance, **résumé comparé** (transcrit vs notes du praticien).
- **RAG 100 % SQLCipher** : embedding multilingue léger via RNE, vecteurs chiffrés,
  **pas de `sqlite-vec`** (cosinus en mémoire dans Hermes sur les vecteurs filtrés par
  `patient_id`, < 5 ms pour des centaines de séances) + **SQLite FTS5** pour l'hybride
  mots-clés (noms propres, médicaments).
- **Contexte ≤ 4 096 tokens** : pyramide **Map-Reduce** en fin de séance (blocs ~10 min
  → résumé structuré persisté). Les synthèses multi-séances et le comparatif de notes
  consomment les résumés persistés + le top RAG, jamais cinq verbatims bruts.
- Pipeline : `EncounterSummaryStep` puis `EmbeddingIndexStep`, après J4, dans la même
  réservation LLM.

---

## 7. Transverse V1

### 7.1 Validation iOS

- iPhone SE 3 : `SpeechTranscriber`, limites `jetsam` 4 Go (Whisper `int4`, palier LLM
  4 Go, MLX), reprise après kill.

### 7.2 UI et workflow produit

- Écran séance + correction manuelle locuteur/mot en **1 tap**, avec recalcul immédiat
  de la prosodie depuis les métriques persistées.
- Onglet Prosodie : séance + évolution longitudinale du patient.
- Prise de notes praticien + **vue comparée** (transcrit vs notes).
- Recherche RAG et synthèses multi-séances avec citations datées.
- Onboarding et téléchargements adaptés au **palier RAM** détecté.

### 7.3 Endurance terrain

- Séances longues (30–60 min), interruptions OS (appels, verrouillage, arrière-plan),
  reprise après kill, thermique et batterie.

---

## 8. Ordre d'exécution

1. **J4.0** — runtime LLM + bench : décide export maison et palier 4 Go.
2. **J4.1** — entrées pures, sans modèle.
3. ~~J4.2 / J4.3~~ — abandonné : pivot acoustique CAM++ (J4 clos le 11/12).
4. **J6** — résumé (`EncounterSummaryStep`) puis embeddings, sur le socle LLM encore chaud.
5. **J5** — runner prosodie et persistance par tour, une fois J6 en place.
6. **Transverse** — iOS, UI, endurance, dans la même fenêtre de validation.

---

## 9. Arbitrages encore ouverts

1. **Gemma 4 E2B** : export communautaire (prefill 512) vs export maison `.pte`.
2. **Palier 4 Go** : Qwen 3 1.7B vs LFM 2.5 1.2B ; Gemma 3 1B seulement par export
   maison.
3. **Embedding J6** : `multilingual-e5-small` n'est pas au catalogue RNE 1.0.0 —
   arbitrer entre `paraphrase-multilingual-MiniLM-L12-v2`, `distiluse-base-multilingual`
   et `LFM2.5-embedding-350M` sur recall@k.
4. **Prosodie** : offline après attribution (ordre canonique) vs live au fil de l'eau.
5. **Correction manuelle** : jusqu'où recalculer (tour seul, fenêtre de dialogue,
   séance entière) et comment versionner le recalcul.

### Tranchés

- **Arbitrage des locuteurs** (11/12) : pas de LLM, passe hybride CAM++ dans
  `SpeakerAttributionStep`.
- **Résumé J6** (11/12) : blocs à ~2 400 tokens de prompt (10 min en borne haute),
  sortie plate `{"themes": string[], "facts": string[]}` avec `[n]` final, sampling
  officiel Gemma 4 (`temperature 1.0`, `topP 0.95`, `topK 64`, `enableThinking: false`,
  `maxNewTokens: 400`), citations résolues en code.
- **Post-correction LLM du transcript** (13/12) : écartée de la V1 — coût de latence
  et gain incertain au regard des étapes DSP.
- **STT natif J3.2** (13/12) : mode « témoin chirurgical » — `EncounterCollator`
  détecte les trous et les divergences fortes (retry ciblé ou marquage incertain),
  jamais de fusion mot-à-mot ; repli Whisper seul sur les appareils sans STT natif
  (A12Z, Android API 31–32).
- **Ordre qualité transcript** (13/12) : (0) mesure WER de référence sur
  `podcast_16k`, `psycho_tcc_16k`, `entretien_clinique_lea_16k`, `farfield_tv_16k` →
  (1) normalisation DSP pré-ASR + fenêtrage et gardes anti-boucle → (2) J3.2 témoin →
  (3) débruitage ML conditionnel par SNR, seulement si les mesures sur fixtures le
  justifient.
