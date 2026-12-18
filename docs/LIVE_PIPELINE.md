# Pipeline live — banc émulé, VAD live, STT natif, arbitrage J4, prosodie J5, mémoire J6

> **Mis à jour le 10/12/2026.** Chantier formalisé le 05/12/2026, avant tout code. Document de
> pilotage : jalons, critères de validation chiffrés, arbitrages. La roadmap V1 complète
> (J4/J5/J6, invariants matériels, transverse) est `docs/V1_ROADMAP.md`. Le design détaillé
> reste `docs/plan-pipeline-live-differe.md` (graphe, dual stream, modes d'exécution) ; la
> régulation de charge est `docs/COOLING.md` (Throttle v1) ; l'architecture générale,
> `docs/app_design_architecture.md`.

Conventions : **[VÉRIFIÉ]** = mesuré chez nous ou présent dans le code · **[SOURCÉ]** = doc
officielle de la plateforme · **[À TESTER]** = hypothèse à confirmer par mesure sur
`podcast_16k`.

---

## 1. Objectif

Transcrire **pendant la séance** (objectif affirmé, plan live-différé § 0) avec trois moteurs
complémentaires, tous strictement on-device :

1. **ASR local** (Whisper turbo, ExecuTorch) — la qualité de transcription, déjà branché ;
2. **STT natif de l'OS** — frontières d'énoncés franches, ponctuation prosodique, coût NPU
   quasi nul, témoin de fiabilité face à Whisper ;
3. **Mini-LLM local** (Gemma 4 E2B sur ≥ 6–8 Go ; Qwen 3 1.7B / LFM 2.5 1.2B sur
   4 Go) — arbitrage sémantique des tours gris, sans jamais réécrire le texte.

La capture devient active : Silero VAD segmente au fil de l'eau pendant l'enregistrement ;
après la séance, CREPE enrichit chaque tour attribué d'une courbe F0 **avant** la destruction
de l'audio. Tout le banc est piloté par `podcast_16k.wav` (10 min de dialogue français
[VÉRIFIÉ]) rejoué **dans le même pipe que le micro**.

## 2. Architecture cible

Graphe cible — **ordre canonique post-séance** (source : `docs/V1_ROADMAP.md` § 3) :

```
record ─► vad ─► segmenting ─► asr ─► diarisation + speaker-attribution ─► prosody
 (live)   (live+)  (curseurs)   (seul)        (CAM++, labels + confiance)      (CREPE+DSP)
                                                                                  │
   embedding-index ◄─ encounter-summary ◄──────────────────────── AudioDestroyer ◄─┘
      (J6)              (J6, llm seul)                              (après prosody)
```

| Étape | Mode cible | Production | Repli / note |
|---|---|---|---|
| `record` (VAD + STT natif live) | live, pendant la capture | audio chiffré + `spoken_phrases` + `speech_track_statements` | pass `vad` offline (reprise après crash) |
| `vad` / `segmenting` | live puis background dosé | carte complétée + fenêtres ASR | les curseurs existants |
| `asr` | `asr` **seul** | `Transcription.speechTurns`, puis libération | inchangé |
| `speaker-attribution` | background (branché [VÉRIFIÉ]) | tours T/P + confiance + marges | inchangé |
| `prosody` (J5) | `pitch` + DSP, offline | `ProsodyMetrics` **par tour/segment** | `docs/plan-prosodie-j5.md` |
| `AudioDestroyer` | après `prosody` | audio chiffré détruit | jamais avant la prosodie |
| `encounter-summary` (J6) | `llm` seul (`freeExcept([])`) | résumé Map-Reduce persisté (blocs + reduce) | LLM absent : step complété sans job |
| `embedding-index` (J6) | `embedding` | chunks + vecteurs SQLCipher | `docs/EMBEDDINGS.md` |

Deux corrections par rapport au graphe antérieur :

1. **La destruction de l'audio n'est plus la dernière étape** : elle est la dernière étape
   **qui a besoin de l'audio**, juste après `prosody`. Aucun step suivant ne relit le PCM.
2. **`prosody` passe après `speaker-attribution`** : les métriques sont calculées par tour
   attribué (patient / clinicien), et le recalcul après correction manuelle se fait depuis
   les métriques persistées, sans audio.

Les clés `encounter-summary` et `embedding-index` sont à ajouter à `StepKey` (valeurs texte,
aucune migration). `StepKey.Prosody` existe déjà mais n'a pas encore de runner. `AudioDestroyer` existe déjà, mais son déclencheur actuel attend que tous
les items soient terminés : il doit être déplacé pour partir **dès la fin de `prosody`**.

---

## 3. Jalon J1 — Source audio émulée (`podcast_16k` dans le pipe micro)

**État** : le faux micro natif existe (Kotlin + Swift, gate `FLAG_DEBUGGABLE` / `#if DEBUG`,
`installSyntheticMicrophone(wavPath, playbackSpeed)` [VÉRIFIÉ, module `secure-recorder`]). La
byte-identity capture ↔ fixture est déjà vérifiée (`CaptureAssertion`, bench Two-voice). Les
runs actuels tournent en ×10.

**Travaux** : mode temps réel (×1) du synthetic microphone, consommation du fichier PCM 16 kHz
par tranches temps réel ; banc reproductible de toute la chaîne (VAD live + STT natif + ASR +
diarisation + arbitrage) sur une seule source.

**Critères de validation** ([À TESTER], sur iPad puis Pixel 10a) :
- wall-clock ×1 = durée audio ± 2 % ; aucun chunk perdu (byte-identity inchangée) ;
- la carte VAD produite à ×1 est identique à celle produite à ×10 (déterminisme) ;
- zéro retard d'écriture chiffrée sur toute la séance (critère du plan live-différé § 4).

**[VÉRIFIÉ] 05/12, Pixel 10a** : cadence ×1 mesurée en vol sur deux relevés du `.dat` chiffré
d'un enregistrement réel armé depuis la carte DevConsole : **~32,3 kB/s contre 32,0 attendus
(+0,9 %, critère ±2 %)** ; écriture chiffrée continue sans burst, stop net au slide-to-end.

---

## 4. Jalon J2 — Silero VAD live à l'enregistrement

**État** : Silero v5 tourne aujourd'hui **en différé** (`VadStep`, job ~60 s, curseur ms,
rejouable au bit près après interruption [VÉRIFIÉ]). Fenêtre 576 samples (64 de contexte +
512), état récurrent `[2,1,128]`, programme XNNPACK 16 kHz [VÉRIFIÉ]. Le dual stream (tampon
PCM avant chiffrement) est spécifié mais pas implémenté (plan live-différé § 2).

**Travaux** : la même classe `Vad` consomme le tampon live pendant la capture ; la carte des
phrases (`SpokenPhrase`) se construit au fil de l'eau ; `segmenting` démarre pendant la
séance. Le pass `vad` offline **reste le filet de reprise** : après un crash, il complète la
carte partielle depuis le flux (reprise déterministe existante) — en régime nominal il ne fait
rien.

**Critères de validation** ([À TESTER]) :
- équivalence live / relecture : écart < 5 ms par borne sur `podcast_16k` (test exigé par le
  plan live-différé § 2 — c'est le critère qui autorise la suppression du pass par défaut) ;
- suppression du pass `vad` offline du profil Défaut (repli de reprise uniquement) ;
- thermique : capture + VAD live restent à Nominal pendant les 10 min, **zéro sonde cooling**
  déclenchée, zéro trou marqué, zéro retard d'écriture ;
- coût : < 5 % CPU moyen pendant la capture [À MESURER].

**[VÉRIFIÉ] 07/12, Pixel 10a** — chemin nominal et reprise :
- capture propre de 106,53 s (fixture ×1, faux micro) : couverture VAD live **106 800 ms ≥ durée**,
  **0 GAP**, item `vad` complété via `completeItemWithoutJob` (curseur 106 800) et **zéro job
  `VadStep` offline** ; `segmenting → asr → speaker-attribution` enchaînent seuls ; thermique
  `Nominal` (headroom 0,63 mesuré), **0 sonde cooling**, 0 retard d'écriture chiffrée.
- reprise validée : capture interrompue par un overlay système (138,48 s) couverte à 63 % par
  le live (GAP marqué sous l'overlay) → le curseur persisté à l'admission fait repartir l'offline
  de 87 120 → 138 480 ms en **un seul job**, zéro doublon.
- correction racine du seed en deux lots : `getPersistedCursorOf` relu à l'admission
  (`PipelineWorker`) + écritures de statut **colonne-scopées** (`updateStatus`/`markRecovered`) —
  l'upsert d'une instance stale clobberait le curseur live à chaque stop.
- reste ouvert : équivalence **live / relecture < 5 ms par borne** (test d'équivalence),
  suppression effective du pass `vad` du profil Défaut, verrou thermique sur 10 min, coût CPU.

---

## 5. Jalon J3 — STT natif 100 % on-device en live

**SDK cibles du projet** [VÉRIFIÉ] : iOS deployment target **26.0**, Android **minSdk 31 /
compileSdk 37 / targetSdk 36**.
- **iOS 26+** : framework `SpeechAnalyzer` + `SpeechTranscriber` — transcription streaming
  on-device, modèles de langue téléchargeables depuis Apple, horodatage au mot [SOURCÉ :
  developer.apple.com/documentation/speechanalyzer]. Directement accessible : la cible de
  déploiement est déjà 26.0.
- **Android API 31+** : `SpeechRecognizer.createOnDeviceSpeechRecognizer()` [VÉRIFIÉ sur le
  SDK local : `android.speech.SpeechRecognizer`] — requiert le service de reconnaissance Google
  (GMS) et le pack du langage. **L'injection de source audio n'existe qu'à partir de l'API 33**
  (`EXTRA_AUDIO_SOURCE` + `_SAMPLING_RATE`/`_ENCODING`/`_CHANNEL_COUNT`, la session se termine
  quand et seulement quand l'audio est fermé) : sur API 31–32 le STT natif ne peut capter que
  le micro réel, en conflit avec `secure-recorder` → **repli Whisper seul acté**. Sur API 33+ :
  `EXTRA_SEGMENTED_SESSION` + `EXTRA_ENABLE_FORMATTING` (quality/latency) ; **timings et
  confidences mot-à-mot = API 34+** (`EXTRA_REQUEST_WORD_TIMING`/`EXTRA_REQUEST_WORD_CONFIDENCE`,
  livrés par des `RecognitionPart` — la clé exacte du Bundle de résultats est journalisée en
  debug par `modules/on-device-speech` et confirmée empiriquement sur le pack FR du Pixel 10a).
  La qualité française, la ponctuation et les timings dépendent du pack du device
  [À TESTER sur Pixel 10a — carte DevConsole `OnDeviceSpeechBenchCard`].
- **Aucune référence STT natif dans le code aujourd'hui** [VÉRIFIÉ] : un module natif
  isomorphe (Kotlin + Swift, pattern `device-status` / `background-execution`) est à créer.

**Forces à exploiter face à l'ASR local** : gestion franche des silences (zéro
hallucination — Whisper en produit sur les pauses), ponctuation prosodique native, frontières
d'énoncés, horodatage et confiance mot-à-mot, coût thermique NPU/DSP quasi nul (vs Whisper :
~35-40 s/segment dosé, pic RAM 2,5-2,7 Go [VÉRIFIÉ]).

**Contrainte médicale absolue** : strictement offline. La transcription OS ne quitte jamais le
device ; validation par run complet **en mode avion** (les deux plateformes) + garde réseau
dans les logs. Pack de langue absent ou service indisponible → **repli gracieux** : le
pipeline tourne sans le STT natif (Whisper seul), l'absence est visible dans les métriques,
jamais bloquante.

**Critères de validation** ([À TESTER], `podcast_16k`) :
- offline prouvé (mode avion, zéro octet réseau) sur iPad et Pixel 10a ;
- WER du STT natif contre la vérité humaine continue, comparé au Whisper device mesuré
  (référence actuelle : 10,7 % Android / 13,2 % iOS simulateur sur l'extrait, M1) ;
- zéro token natif produit hors parole (hallucination sur silences = 0) ;
- frontières d'énoncés OS comparées à la carte Silero (IoU des bornes, seuil à fixer après
  première mesure) ; présence et qualité des horodatages au mot ;
- thermique : delta batterie/température ≈ 0 sur le pass live.

**[VÉRIFIÉ] 08/12** — mesure des trois moteurs sur `podcast_16k.wav` (625 s, dialogue à deux
voix), référence humaine continue **2 142 mots**, WER via `tools/bench/text_normalization.py`
+ `jiwer` :

| Axe | Pixel 10a — SODA | iPad A12Z — `DictationTranscriber` | Mac M5 Pro — `SpeechTranscriber` |
|---|---|---|---|
| Énoncés | 35 | 41 | 46 |
| Mots produits | 1 595 | 377 | 2 036 |
| Rappel (÷ 2 142) | 74,5 % | 17,6 % | **95,1 %** |
| WER | 37,1 % | 85,6 % | **17,9 %** |
| hits / sub / del / ins | 1 407 / 148 / 587 / 59 | 313 / 42 / 1 787 / 4 | 1 829 / 150 / 163 / 71 |
| Timings mot-à-mot | 1 520 / 1 595 (95 %) | 319 / 377 (85 %) | **2 036 / 2 036 (100 %)** |
| Mot le plus long | — | 3,93 s | 2,52 s |
| Confiance > 0 | 0 / 1 595 | 65 / 377 (17 %) | **2 036 / 2 036 (100 %)**, méd. 0,962 |
| Écart inter-énoncés (méd. / max) | 240 / 660 ms | 8 610 / 63 930 ms | 120 / 2 160 ms |
| Ponctuation | 35/35 énoncés | 28 marques / 19 énoncés | 222 marques / 45 énoncés |
| Wall / RTF | 625,6 s / ≈ 1,0 | 55,6 s / 0,089 | 5,7 s / 0,0089 |
| Thermique | 0 → 0 | 0 → 0 | — (desktop) |
| Réseau | 0/0 | 0/0 | non mesuré (spike desktop) |

- Les trois colonnes tournent sur la **même fixture** ; l'iPad et le Mac avec la configuration
  explicite du module (`farField`, `volatileResults`, `frequentFinalization`,
  `[.audioTimeRange, .transcriptionConfidence]`). Le preset `DictationTranscriber` seul donnait
  6 énoncés / 387 mots / WER 85,48 % : la config explicite ne récupère aucun texte, elle corrige
  seulement la segmentation et les timings.
- Témoin `analyzeSequence(from:)` (API fichier Apple) : résultat iPad **identique au mot près**
  au run par notre `SpeechPcmWriter`/`AsyncStream` → plomberie innocente, limite du moteur.

**J3.2 — tranche A (collation) : faite [VÉRIFIÉ]**

- `speech_track_statements` persiste chaque énoncé finalisé de chaque piste native
  (`sourceId`, `mode`, `originMs`, bornes, texte, timings de mots) ; `TrackStatementReader`
  replace l'horloge moteur sur la timeline de séance.
- `TranscriptCollator` + `WordAligner` + `WordBreaker` comparent chaque piste au texte de
  référence (Whisper) sans jamais le réécrire ; `CollationDeltaFormatter` produit le delta
  borné que le prompt J4 ajoutera.
- `EncounterCollator` expose la collation **à la demande** (tours attribués +
  `speech_track_statements`) : **pas de `StepKey.Collation`**, pas de table redondante.
  Delta visible dans l'export DevConsole (`EncounterExport`).

**J3.2 — tranche B (live) : faite [VÉRIFIÉ, Pixel 10a]**

- `modules/on-device-speech` (Swift/Kotlin isomorphe) : `SpeechTranscriber` iOS 26,
  `SpeechRecognizer` on-device Android 34+ (SODA), locale région-qualifiée, timings et
  confiances selon la matrice ci-dessus.
- `LivePcmPump` → `LivePhraseCutter` (Silero VAD live) + `LiveSpeechTrackWriter`
  (lots de 250 ms, silence injecté sur trou de capture, persistance des énoncés).
- Le moteur OS tourne **hors `ModelCache`** : jamais compté dans `freeExcept`, jamais
  empilé avec Whisper ou Gemma.
- Instanciation par `Container.factory`, export DevConsole ; aucune dérive d'horloge
  observée sur le run Pixel 10a.

**Reste ouvert (J3.2)** : trancher la stratégie **témoin / remplacement sélectif / fusion
mot-à-mot**. Aujourd'hui la collation est un **témoin** : Whisper reste le texte de
référence, les pistes n'apportent que bornes, couverture, confiance et variantes.

**Matrice matérielle actée** :
- **`SpeechTranscriber` (iOS A14+ / M1+, macOS 26+)** = signal complet — timings 100 %,
  confiance 100 % (médiane 0,962), ponctuation native, rappel 95,1 %, WER 17,9 % ; reste
  derrière Whisper turbo (10,7 % Android) sur la qualité du texte, devant sur le signal.
- **Android API 34+ (SODA)** = signal partiel — timings 95 %, ponctuation 35/35, thermique nul,
  **aucune confiance** (0 partout), WER 37,1 %.
- **iOS A12Z (`DictationTranscriber`) et Android API 31–32** = **repli Whisper seul** — l'A12Z
  couvre l'audio mais perd 82 % du contenu (trous jusqu'à 64 s) ; l'API 31–32 ne peut pas
  injecter l'audio (`EXTRA_AUDIO_SOURCE` = API 33).

**Deux notes SDK Apple [VÉRIFIÉ]** :
- `SpeechTranscriber` doit être construit par l'init explicite
  `attributeOptions: [.audioTimeRange, .transcriptionConfidence]` — le preset
  `.timeIndexedTranscriptionWithAlternatives` ne demande que `[.audioTimeRange]`, donc la
  confiance reste à 0. La ponctuation n'est pas une option (`TranscriptionOption` ne contient
  que `.etiquetteReplacements`) : elle est native.
- `AssetInventory.status(forModules:)` et `reserve(locale:)` ne sont **pas des gates durs** : sur
  macOS 27.2.1, `status` oscille entre `supported` et `installed`, `assetInstallationRequest`
  renvoie `nil`, et `reserve` a renvoyé `false` — l'analyse tourne et peuple 100 % des
  confiances. Un statut `supported` ne doit donc jamais être lu comme un échec du moteur ; le
  banc offline garde sa garde `installed` (preuve que rien ne se télécharge en mode avion).

---

## 6. Jalon J4 — Socle LLM ExecuTorch et arbitrage des locuteurs

Spécification détaillée et sous-jalons : `docs/V1_ROADMAP.md` § 4.

**Runtime** : API **impérative** de `react-native-executorch` 1.0.0, hors hook React :
`createLLMRunner(modelPath, tokenizerPath)` → `prefill()`, `generate()`, `dispose()`.
Intégration à `ModelCache` / `freeExcept` ; capability générique `llm`, **hors
onboarding**. Aucun autre runtime LLM (ni LiteRT-LM, ni llama.cpp, ni Vulkan en 0.11.x).

**J4.0 — bench** : temps de chargement, RAM/PSS avant / pic / après `dispose()`, tok/s
prefill et decode sur prompt court **et** prompt réaliste de 2 000–3 000 tokens. Ce dernier
point tranche le besoin d'un export `.pte` maison (les exports communautaires Gemma 4 E2B
limitent souvent le prefill à 512 tokens).

**J4.1 — entrées pures** : `speakerPurity`, `speakerReliability`, `wardMargin` en champs
optionnels du JSON `SpeechTurn` (rétrocompatible) ; `ArbitrationRequest` + fenêtre de
dialogue bornée, testables sans modèle.

**J4.2 — `speaker-arbitration` : ABANDONNÉ (11/12/2026)**. L'arbitrage LLM ne passe pas la
barre : Qwen 3 1.7B et Gemma 4 E2B échouent pareil sur les tours mono-faux, et
`pyannote/segmentation-3.0` n'apporte rien sur ses quatre usages. La re-labellisation des
tours longs est assurée par la passe hybride CAM++ de `SpeakerAttributionStep` (≥ 1 200 ms,
**90,1 %** sur `podcast_16k`, +22 / −0). Détail et mesure : `docs/V1_ROADMAP.md` § 4.

Ce qui reste du socle J4 et sert J6 : `LlmRunner` (API impérative), `LlmChatTemplate`,
`scripts/LlmBench/`. `src/Pipeline/LlmArbitration/*` et `SpeakerArbitrationStep` sont
supprimés (`601bdcfe`).

---

## 7. Jalon J5 — Prosodie et psychiatrie computationnelle

Spécification complète : `docs/plan-prosodie-j5.md`. Résumé :

- **Positionnement strict** : aide à l'observation, marqueurs acoustiques et temporels
  objectifs ; **aucun diagnostic ni étiquette psychiatrique**. L'interprétation reste au
  clinicien.
- **Longitudinal** : chaque séance comparée à la **ligne de base propre du patient**
  (`PatientMatcher`, historique multi-séances).
- **Trois familles** : mélodie/hauteur (CREPE : F0 médiane, dispersion en demi-tons,
  étendue, stabilité intra-tour) ; rythme et latence (VAD + timings de mots : latence de
  réponse, débit articulatoire, pauses, ratio de parole, chevauchements) ; dynamique et
  qualité vocale (DSP léger : RMS dB, ratio voisé/non-voisé).
- **Emplacement** : après `speaker-attribution`, avant `AudioDestroyer`. Métriques
  **par tour/segment**, pour recalculer les agrégats après correction manuelle de locuteur
  sans audio.

**État CREPE [VÉRIFIÉ]** : CREPE **tiny** exporté et validé (04-05/11) —
`export_crepe_pte.py` (torchcrepe → XNNPACK), entrée figée `[1,1024]`, 360 bins,
`min_frequency_hz: 31,7`, bit-exact desktop vs ExecuTorch (cos ≈ 1,0), tones 220/440/880 Hz
à 0,35 % d'erreur ; `PitchModel` + capability `pitch` + `PitchConfig` YAML existent, et la
carte DevConsole « VAD + Pitch smoke » exécute déjà CREPE on-device. La clé
`StepKey.Prosody` existe mais **aucun runner ne la queue encore**. CREPE > SwiftF0 acté le
04/11 (SwiftF0 reste possible par swap de config). ExecuTorch reste le seul moteur.

**Écart de schéma** : l'entité `ProsodyMetrics` actuelle est une par encounter et porte
`voiceFrames` ; la cible J5 est une ligne par tour/segment (clé de recalcul après
correction de locuteur). Le choix exact se tranche à l'ouverture de J5, avec une migration
versionnée si une table existante change.

**Critères de validation** ([À TESTER], `podcast_16k`) : parité device/desktop en cents ;
coût et RAM par fenêtre dans `metrics.jsonl` ; `ProsodyMetrics` peuplée par tour, taille de
ligne bornée ; recalcul après correction de locuteur identique au calcul initial ; renfort
J4 sur les phrases ambiguës [À TESTER après J4].

---

## 8. Jalon J6 — Mémoire clinique, RAG local et synthèse

Spécification complète : `docs/EMBEDDINGS.md`. Quatre usages : recherche sémantique
multi-séances, synthèse longitudinale, résumé structuré de séance, **résumé comparé**
transcrit vs notes du praticien.

- **RAG 100 % SQLCipher** : embedding multilingue léger via RNE, vecteurs chiffrés,
  **pas de `sqlite-vec`** (cosinus en Hermes sur les vecteurs filtrés par `patient_id`,
  < 5 ms pour des centaines de séances) + **SQLite FTS5** pour l'hybride mots-clés.
- **Contexte ≤ 4 096 tokens** : `EncounterSummaryStep` calcule en fin de séance une pyramide
  **Map-Reduce** par blocs ~10 min, persistée. Les synthèses multi-séances et le comparatif
  de notes consomment les résumés persistés + le top RAG, jamais cinq verbatims bruts.
- **Pipeline** : `EncounterSummaryStep` charge le LLM seul (`freeExcept([])`) et le
  libère à la fin du passage ; `EmbeddingIndexStep` charge `embedding` seul
  (~100–200 Mo) et indexe les tours/blocs.

---

## 9. Questions ouvertes / arbitrages à trancher

1. **STT natif vs ASR local (J3.2)** : trois options — (a) **témoin de fiabilité** (l'OS ne
   s'affiche pas, il score/doute Whisper), (b) **remplacement sélectif par fenêtre**, (c)
   **fusion de texte** mot à mot. Aujourd'hui la collation est un témoin ; à trancher après
   les mesures WER de la matrice J3.1.
2. **Mode du banc (J1)** : temps réel ×1 vs accéléré ×10 — proposition : bench des jalons en
   ×1, suite E2E conservée en ×10.
3. **Qui tient les frontières d'énoncés (J3)** : le STT natif produit ses propres énoncés —
   Silero reste-t-il le maître des bornes (STT natif contraint à ses fenêtres) ou l'inverse ?
4. **LLM (J4)** : export communautaire Gemma 4 E2B (prefill 512) vs export maison `.pte`
   (`8da4w` + `emb4`, MLX `int4`) ; palier 4 Go Qwen 3 1.7B vs LFM 2.5 1.2B ; taille du
   contexte dialogue, format de prompt versionné.
5. **Prosodie (J5)** : granularité (tour, fenêtre de dialogue, segment VAD), baseline
   minimale, périmètre exact des résumés persistés par tour.
6. ~~**`speaker-arbitration` (J4)**~~ : tranché — pas de LLM, passe CAM++ dans
   `SpeakerAttributionStep` (11/12).
7. **Ponctuation du STT natif (J3)** : alimente-t-elle l'onglet Transcription (fusion de
   texte) ou uniquement le résumé J6 ?
8. **Embedding (J6)** : `multilingual-e5-small` absent du catalogue RNE 1.0.0 — arbitrer
   entre MiniLM multilingue, distiluse et LFM 2.5 350M sur recall@k.
