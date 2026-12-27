# Roadmap V1 — J4, J5, J6 et transverse

> **Mis à jour le 27/12/2026** (`dev` `516a84da`). Document de pilotage de la V1. Les
> tâches ouvertes restent dans `TODO.md` ; les mesures J1-J3 dans `docs/LIVE_PIPELINE.md` ;
> les invariants d'architecture dans `docs/app_design_architecture.md`. Spécifications
> détaillées : `docs/plan-prosodie-j5.md` (J5), `docs/EMBEDDINGS.md` (J6),
> `docs/COOLING.md` et `docs/plan-compute-budget.md` (Throttle). UI V1 : `docs/DESIGN.md`
> (§2.6 = prochain écran).
>
> **État au 27/12/2026** : J1 à J5 livrés, socle LLM J4.0 livré, résumé de séance livré
> (J6 1/2), UI V1 complète (`DESIGN.md` §1, §2.1–§2.5, §3), `PatientMatcher` v2 calibré.
> Non démarrés : embeddings/RAG J6, NER PII cohérente, pack scénario *Métamorphose*.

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
| **J4.0 — socle LLM ExecuTorch** | `createLLMRunner` (RNE 1.0.0, API impérative ; génération sur worker natif via `executeAsync`), `LlmChatTemplate`, catalogue `llm` (Gemma 4 E2B `8da4w`). Arbitrage des locuteurs abandonné (pivot acoustique CAM++, `601bdcfe`). | `src/InferenceModel/Llm/` ; `tests/InferenceModel/Llm/`. |
| **J5 — prosodie** | `ProsodyStep` (CREPE + DSP `tiro-dsp`), métriques par tour, comparaison à l'habitude du patient, onglet Voix ; `VoiceHistoryLoader` et écran « Sa voix au fil des séances » (PR #12). | `docs/plan-prosodie-j5.md` ; `docs/prosody-missing.md` (§3 à §8 ouverts). |
| **J6 (1/2) — résumé de séance** | `EncounterSummaryStep` (`encounter-summary@2.2.0`), Map-Reduce par blocs, à la demande depuis la séance (`requestSummaryNow`), onglet Résumé, mini-résumé de la fiche sujet, export. | `src/Pipeline/Step/EncounterSummaryStep.ts` ; `tests/Pipeline/Step/EncounterSummaryStep.test.ts`. |
| **UI V1 complète** | `docs/DESIGN.md` §1, §2.1–§2.5 et §3 : avant la séance, export, suivi de l'analyse + confirmation du sujet, modèles, historique vocal, déverrouillage biométrie-first. | PR #4 à #12 ; vérifié sur iPad Pro le 27/12. |
| **PatientMatcher v2** | CAM++ 250f (`speaker-campp@1.2.0`), seuils calibrés **0,82 / 0,15 / 0,55 / 0,05**, biocode cumulé pondéré L2 par poids de parole (`Patient.mergeBiocode`), `biocodeModelVersion` versionné, confirmation en zone grise (`isConfirmed`, `suggestedPatientId`), `reassignPatientAndPruneProvisional`. | PR #3 et #9 ; revalidation terrain sur 10–20 séances même salle / même micro à faire (`TODO.md`). |
| **Modèles et moteur** | Silero VAD v6.3, CAM++ `campp-250f`, CREPE seuil voisé 0,5 + DSP `tiro-dsp` 2.2.0 ; Whisper turbo `8da8w-v2` par défaut, moteur Parakeet-ultra derrière le contrat `AsrEngine` (bascule DevConsole) ; Throttle AIMD + télémétrie JSONL. | `src/Api/mocks/inference-models.json` ; commits du 19 au 27/12. |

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
| 5 | **`ProsodyStep` (J5, livré)** | `pitch` + DSP | `ProsodyMetrics` **par tour/segment** | CREPE + DSP léger sur PCM |
| 6 | **`AudioDestroyer`** (acteur, pas un `StepKey`) | — | audio chiffré détruit définitivement | **impérativement après `ProsodyStep`** ; déclenché par `EncounterFinalizer.destroyIfReleased` dès que `StepGraph.isAudioConsumed` (livré) |
| 7 | ~~`SpeakerArbitrationStep` (J4)~~ **supprimé** | — | — | L'arbitrage LLM a été retiré (`601bdcfe`) : les tours longs sont re-labellisés par la passe hybride CAM++ de `SpeakerAttributionStep` (tours ≥ 1 200 ms, **90,1 %** sur `podcast_16k`, +22 / −0). |
| 8 | **`EncounterSummaryStep` (J6, livré)** | `llm` seul (`freeExcept([])`) | résumé Map-Reduce par blocs (~2 400 tokens de prompt, 10 min en borne haute), persisté, à la demande | `dependsOn: speaker-attribution, prosody` ; plus de réservation partagée avec l'étape 7 |
| 9 | **`EmbeddingIndexStep` (J6, à faire)** | `embedding` | tours/blocs découpés et indexés dans SQLCipher | ~100–200 Mo |

**Conséquences à acter** :

- La destruction de l'audio n'est plus « la dernière étape du graphe » : elle est la
  **dernière étape qui a besoin de l'audio**. Aucun step après elle ne doit relire le
  PCM.
- `ProsodyStep` dépend des labels de `SpeakerAttributionStep` : c'est ce qui permet des
  métriques **par tour patient**. Le recalcul après correction manuelle d'un locuteur
  doit donc se faire **depuis les métriques persistées par tour**, sans audio.
- `StepKey.EncounterSummary` (`encounter-summary`) est livrée et branchée ; `StepKey.Prosody` tourne dans le graphe (J5 livré) ; `embedding-index` reste à ajouter à `StepKey` (aucune
  migration nécessaire, valeurs texte). `speaker-arbitration` n'existe plus.
- **Livré** : `EncounterFinalizer` déclenche `AudioDestroyer.destroyIfReleased` dès que `StepGraph.isAudioConsumed` est vrai (tous les steps qui exigent l'audio sont terminés), sans attendre le résumé.

---

## 4. J4 — Socle LLM ExecuTorch et arbitrage des locuteurs

**Statut (27/12/2026) : J4.0 livré, J4.1 à J4.3 abandonnés (pivot acoustique du 11/12) ; J4 clos.**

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

**Statut (27/12/2026)** : J5 est implémenté et le lot §2.5 de `DESIGN.md` est livré
(PR #12) — `ProsodyStep` mesure pitch, articulation et pauses par tour, la comparaison à
l'habitude, l'onglet Voix et l'écran « Sa voix au fil des séances » sont en place ;
`VoiceHistoryLoader` expose la série complète par sujet (date, valeur, bande d'habitude,
raison d'exclusion). Restent ouverts : les écarts suivis dans `docs/prosody-missing.md`
(§3 à §8 ; les points 1 et 2 sont soldés) et les lots 2/4 de la refonte J5.2-R (simulation
d'habitude, banc split-half — `docs/archive/plan_de_refonte_prosodie_baseline_j5_2_r.md`).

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

Spécification complète : `docs/EMBEDDINGS.md`.

**Statut (27/12/2026)** : le **résumé de séance** est livré (`EncounterSummaryStep`, Map-Reduce
par blocs, à la demande depuis la séance, onglet Résumé, mini-résumé et export). Les
embeddings, la recherche hybride, les synthèses multi-séances et le résumé comparé ne sont
**pas démarrés** : `docs/EMBEDDINGS.md` porte le bandeau « Spec validée — implémentation non
démarrée ». Prochain jalon : J6 — Embeddings & RAG local (§ 8).

- **Quatre usages** : recherche sémantique multi-séances, synthèse longitudinale,
  résumé structuré de séance, **résumé comparé** (transcrit vs notes du praticien).
- **RAG 100 % SQLCipher** : embedding multilingue léger via RNE, vecteurs chiffrés,
  **pas de `sqlite-vec`** (cosinus en mémoire dans Hermes sur les vecteurs filtrés par
  `patient_id`, < 5 ms pour des centaines de séances) + **SQLite FTS5** pour l'hybride
  mots-clés (noms propres, médicaments).
- **Contexte ≤ 4 096 tokens** : pyramide **Map-Reduce** en fin de séance (blocs ~10 min
  → résumé structuré persisté). Les synthèses multi-séances et le comparatif de notes
  consomment les résumés persistés + le top RAG, jamais cinq verbatims bruts.
- Pipeline : `EncounterSummaryStep` (livré, après `speaker-attribution` et `prosody`) puis
  `EmbeddingIndexStep` (à faire, capability `embedding` seule).

---

## 7. Transverse V1

### 7.1 Validation iOS

- iPhone SE 3 : `SpeechTranscriber`, limites `jetsam` 4 Go (Whisper `int4`, palier LLM
  4 Go, MLX), reprise après kill.

### 7.2 UI et workflow produit

- **Livré** (PR #4 à #12, `docs/DESIGN.md` §1, §2.1–§2.5, §3) : avant la séance, export, suivi de l'analyse + confirmation du sujet, page des modèles, onglet Voix + évolution longitudinale (« Sa voix au fil des séances »), déverrouillage biométrie-first.
- **À faire** : bloc Accueil + identification / nommage symbolique (§2.6 de `DESIGN.md`, premier chantier du § 8).
- **À faire** : écran séance + correction manuelle locuteur/mot en **1 tap**, avec recalcul immédiat de la prosodie depuis les métriques persistées.
- **À faire (J6)** : prise de notes praticien + **vue comparée** (transcrit vs notes), recherche RAG et synthèses multi-séances avec citations datées.
- **À faire** : onboarding et téléchargements adaptés au **palier RAM** détecté.
- **Ouvert** : durée restante et « Reprendre » sur `QueueScreen` (`DESIGN.md` §3.2) ; masquage des noms propres dans `ExportSheet` (§2.2, brancher sur le NER cohérent) ; retour propre après réattribution d'un provisoire (§2.6).

### 7.3 Endurance terrain

- Séances longues (30–60 min), interruptions OS (appels, verrouillage, arrière-plan),
  reprise après kill, thermique et batterie.

---

## 8. Ordre d'exécution (au 27/12/2026)

Fait : J1 à J5, le socle LLM (J4.0), le résumé de séance, l'UI V1 (`DESIGN.md` §1 à §3) et `PatientMatcher` v2.

Ordre des prochains chantiers :

1. **Bloc Accueil + écran d'identification et nommage symbolique** (`docs/DESIGN.md` §2.6) : bloc ocre « Nouveau sujet à identifier » sur `HomeScreen` (date, 1ʳᵉ ligne du résumé, candidat proche, bouton « Identifier ») + variante douce pour nommer le premier sujet ; écran `VoiceIdentificationScreen` (`/main/identify/[encounterId]`) en trois zones — rappel de la séance (résumé), association (« C'est [Sujet] » / « Choisir un autre sujet… » → `reassignPatientAndPruneProvisional` + retour propre vers la fiche cible), nouveau sujet (3 noms symboliques proposés par le LLM local dès la 1ʳᵉ séance, régénération, champ libre, `Patient.memorableLabel`, couleur et `displayRank` inchangés, « Garder Sujet N »).
2. **Pack scénario autonome *Métamorphose* en build `Release` téléphone** : cinq lundis factices, hors DevConsole, sous le flag `EXPO_PUBLIC_SCENARIO_MODE=1`. Il exerce le parcours complet (séance → analyse → sujet → résumé → nommage) sur un téléphone réel sans aucun outillage de dev, et sert de banc au chantier suivant.
3. **J6 — Embeddings & RAG local** (`docs/EMBEDDINGS.md`, non démarré) : jeu d'évaluation recall@k (corpus *Métamorphose*), capability `embedding`, `TranscriptChunk` + FTS5, `EmbeddingIndexStep`, recherche ponctuelle et `searchEvolution`, synthèses longitudinales et résumé comparé.
4. **NER / Anonymisation PII cohérente par patient** : modèle `.pte` ExecuTorch **exclusivement** (zéro ONNX Runtime), `PatientEntityAlias` chiffré en SQLCipher, compteurs monotones par `(patientId, category)` fusionnés à la réattribution, toutes entités PII (personnes, lieux, organisations, dates exactes, contacts, identifiants) ; branche ensuite le masquage des noms propres de `ExportSheet` (`DESIGN.md` §2.2).

En parallèle, transverse :

- **Revalidation terrain `PatientMatcher`** : 10–20 séances réelles même salle / même micro pour confirmer les seuils calibrés sur CAM++ 250f (`0,82 / 0,15 / 0,55 / 0,05`).
- **Correction du retour** après réattribution / suppression d'un sujet provisoire (couvert par le chantier 1, `DESIGN.md` §2.6 B).
- **iOS iPhone SE 3** (`SpeechTranscriber`, `jetsam` 4 Go) ; **endurance** (séances 30–60 min, interruptions OS, reprise après kill) ; **durée restante / « Reprendre »** sur `QueueScreen`.

---

## 9. Arbitrages encore ouverts

1. **Gemma 4 E2B** : export communautaire (prefill 512) vs export maison `.pte`.
2. **Palier 4 Go** : Qwen 3 1.7B vs LFM 2.5 1.2B ; Gemma 3 1B seulement par export
   maison.
3. **Embedding J6** : `multilingual-e5-small` n'est pas au catalogue RNE 1.0.0 —
   arbitrer entre `paraphrase-multilingual-MiniLM-L12-v2`, `distiluse-base-multilingual`
   et `LFM2.5-embedding-350M` sur recall@k.
4. **Correction manuelle** : jusqu'où recalculer (tour seul, fenêtre de dialogue,
   séance entière) et comment versionner le recalcul.
5. **Modèle NER PII** : `.pte` ExecuTorch exclusivement (zéro ONNX) ; candidat à trancher
   au banc de rappel / précision sur entités françaises, avant tout export.

### Tranchés

- **Arbitrage des locuteurs** (11/12) : pas de LLM, passe hybride CAM++ dans
  `SpeakerAttributionStep`.
- **Prosodie** (J5, 18/12) : offline après `speaker-attribution`, avant l'audio détruit ;
  corrigé une fois pour toutes par ce choix (le recalcul après correction manuelle lit
  les métriques persistées par tour).
- **UI V1** (27/12) : `DESIGN.md` §2.1 à §2.5 et §3 livrés.
- **Nommage des sujets** (27/12, `DESIGN.md` §2.6) : pseudonyme numéroté + `memorableLabel`
  symbolique optionnel (2–4 mots, motif narratif non identifiant), proposé par le LLM
  local dès la 1ʳᵉ séance ; couleur et `displayRank` inchangés.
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
