# Pipeline live — banc émulé, VAD live, STT natif, arbitrage Gemma 4, prosodie CREPE

Chantier formalisé le 05/12/2026, avant tout code. Document de pilotage : jalons, critères de
validation chiffrés, arbitrages à trancher. Le design détaillé reste
`docs/plan-pipeline-live-differe.md` (graphe, dual stream, modes d'exécution) ; la régulation
de charge est `docs/COOLING.md` (Throttle v1) ; l'architecture générale,
`docs/app_design_architecture.md`.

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
3. **Mini-LLM local** (Gemma 4) — arbitrage sémantique des tours gris, sans jamais réécrire
   le texte.

La capture devient active : Silero VAD segmente au fil de l'eau pendant l'enregistrement et
CREPE enrichit chaque phrase d'une courbe F0 avant la destruction de l'audio. Tout le banc est
piloté par `podcast_16k.wav` (10 min de dialogue français [VÉRIFIÉ]) rejoué **dans le même
pipe que le micro**.

## 2. Architecture cible

Graphe cible (les clés `StepKey` existent sauf `speaker-arbitration`, jamais de migration
nécessaire [VÉRIFIÉ]) :

```
record ──► vad ──► prosody ──► segmenting ──► asr ──► speaker-attribution ──► speaker-arbitration ──► destruction de l'audio
 (live)   (live)   (CREPE)      (curseurs)    (curseurs)     (diarisation)        (NOUVEAU, LLM)          (toujours en dernier)
```

| Étape | Mode cible | Production | Repli |
|---|---|---|---|
| `record` (VAD + STT natif live) | live, pendant la capture | carte des phrases + transcription OS | pass `vad` offline (reprise après crash) |
| `prosody` (CREPE) | offline sous Throttle (J5) puis live | `ProsodyMetrics` par tour | — |
| `segmenting` / `asr` | background dosé (curseurs actuels) | fenêtres + SpeechTurns | inchangé |
| `speaker-attribution` | background (branché, bench Two-voice [VÉRIFIÉ]) | tours T/P + incertains | inchangé |
| `speaker-arbitration` | après déchargement ASR/diarisation | arbitrages bornés (labels, scissions) | statu quo (tour reste incertain) |
| destruction audio | dernière étape du graphe | — | — |

La destruction de l'audio n'est pas encore implémentée (item M2) : l'ordre du graphe ci-dessus
est la garantie que `prosody` et `speaker-arbitration` s'exécutent **avant** elle, conformément
au cycle de vie acté (l'audio est détruit à la fin de l'analyse complète, dans tous les cas).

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

## 6. Jalon J4 — Arbitrage sémantique mini-LLM (Gemma 4)

**Nouveau step `speaker-arbitration`** (`StepKey` à ajouter, dépend de
`speaker-attribution`), exécuté sous `Throttle` **après déchargement des modèles ASR et
diarisation** (`JobResourcePreparer` / `ModelCache` — prérequis déjà posé en M5). Un job =
une réservation Throttle complète (mémoire vérifiée avant chargement, journal `[Throttle]`,
attentes thermiques/batterie existantes).

**Entrées** : fenêtre bornée de contexte dialogue (pas la séance entière), ponctuation,
`purity`/`reliability` des tours (`SpeakerTimeline`), marges Ward par phrase, courbes F0 de
CREPE (J5). Le LLM ne voit **jamais** d'audio et ne reçoit aucune donnée hors device.

**Sortie bornée** : des **décisions** — trancher les tours gris (classés T ou P) et scinder
les bulles mélangées (ex. « On se tutoie ? / Oh on se tutoie » en deux tours bornés). Le
texte des segments est **invariant** : le garde-fou déterministe rejette toute sortie qui
modifie, fusionne ou reformule du texte (diff exact), et retombe sur le statu quo (tour
reste incertain) en cas de sortie invalide. Chaque arbitrage est journalisé (entrées, score,
décision) pour audit — l'app mesure et attribue, elle n'interprète pas.

**Modèle** : Gemma 4 via le module LLM de `react-native-executorch` (variantes gemma-4 au
catalogue pré-packagé [VÉRIFIÉ, doctrine catalogue 28/10]) ; correction LLM déjà mesurée sur
Mac via llama.cpp (Gemma 4 E2B GGUF, 13/11) — **à revalider sur device** avant intégration
(décision actée). Taille/quantization et budget RAM : [À MESURER] (ordre de grandeur cible :
≤ 1,5 Go int4, après déchargement du 2,7 Go Whisper, sur appareil 6 Go).

**Critères de validation** ([À TESTER], tours incertains annotés manuellement sur
`podcast_16k`) :
- base réelle : **31–32 tours incertains** (autopsie du 04/12 : **22 mélanges bi-voix + 9 gris
  mono-voix**) ; ≥ 80 % tranchés correctement, **zéro faux flip** contre la répartition
  manuelle ;
- scissions de bulles mélangées : bornes produites cohérentes avec la carte des phrases ;
- garde-fou : test structurel « le texte est invariable » (diff exact) ;
- temps d'arbitrage < 60 s sur `podcast_16k`, RAM conforme, zéro invariant Throttle violé.

---

## 7. Jalon J5 — Prosodie CREPE (F0 + voisement)

**Rôle** : courbe de pitch (F0) et confiance de voisement sur les segments de parole, pour
1. **l'analyse prosodique** (intonation, contours question/affirmation, rythme, indicateurs
   exploitables cliniquement — l'app mesure, elle n'interprète pas) ;
2. **le renfort diarisation & Gemma 4** : sauts de registre vocal / coupures dans une bulle
   mélangée, phrases courtes ambiguës (marge < 0,03).

**État [VÉRIFIÉ]** : CREPE **tiny** est déjà exporté et validé (04-05/11) —
`export_crepe_pte.py` (torchcrepe → XNNPACK), entrée figée `[1,1024]`, 360 bins,
`min_frequency_hz: 31,7`, bit-exact desktop vs ExecuTorch (cos ≈ 1,0), tones 220/440/880 Hz
à 0,35 % d'erreur ; `PitchModel` + capability `pitch` + `PitchConfig` YAML existent, et la
carte DevConsole « VAD + Pitch smoke » exécute déjà CREPE on-device. La clé
`StepKey.Prosody` existe mais **aucun runner ne la queue encore**. L'arbitrage CREPE >
SwiftF0 a été acté le 04/11 (SwiftF0 reste possible par swap de config). ONNX Runtime est
écarté — ExecuTorch reste le seul moteur.

**Emplacement dans la chaîne (arbitrage à poser)** :
- **Option A (recommandée pour la V1)** : step `prosody` offline dédié sous `Throttle` +
  `JobResourcePreparer` (curseur ms, idempotent), après `vad`, en parallèle de
  `segmenting` — graphe du plan live-différé § 1 ; s'exécute nécessairement avant la
  destruction de l'audio (dernière étape du graphe).
- **Option B (cible du pipeline live complet)** : exécution légère au fil de l'eau sur les
  fenêtres Silero pendant la capture (live) — économise une relecture mais ajoute du travail
  pendant l'enregistrement (budget thermique, critère du régime doux).

**Runtime & budget** : variante **tiny** (export existant) ; `small` à exporter seulement si
tiny se révèle insuffisant sur nos fixtures (décision du 10/11 : toute variante est mesurée
sur les fixtures et le runtime cible avant intégration). Empreinte RAM, temps par fenêtre
1024 samples et coût thermique : [À MESURER] sur `podcast_16k`.

**Stockage** : métriques prosodiques **résumées** par tour/phrase persistées dans
`ProsodyMetrics` (entité existante, `voiceFrames` [VÉRIFIÉ]) : F0 médiane/plage, voisement,
indicateurs de contour — pas de série brute full-rate : une fois l'audio détruit, rien de
lourd ne doit survivre sans usage défini.

**Critères de validation** ([À TESTER], `podcast_16k`) :
- parité device vs desktop torchcrepe (écart médian en cents ; référence du 05/11 : 0,35 %
  sur tones) ;
- coût et RAM mesurés par fenêtre, journalisés dans `metrics.jsonl` (bench-metrics-v1) ;
- `ProsodyMetrics` peuplée par tour, taille de ligne bornée ;
- usage diarisation : les phrases courtes ambiguës gagnent des arbitrages corrects via J4
  [À TESTER après J4].

---

## 8. Questions ouvertes / arbitrages à trancher

1. **STT natif vs ASR local (J3)** : trois options — (a) **témoin de fiabilité** (l'OS ne
   s'affiche pas, il score/doute Whisper), (b) **remplacement sélectif par fenêtre**, (c)
   **fusion de texte** mot à mot. Le germe acté est (a) puis fusion arbitrée (TODO § 6,
   « Après la V1 »). À trancher après les premières mesures WER J3.
2. **Mode du banc (J1)** : temps réel ×1 vs accéléré ×10 — proposition : bench des jalons en
   ×1, suite E2E conservée en ×10.
3. **Qui tient les frontières d'énoncés (J3)** : le STT natif produit ses propres énoncés —
   Silero reste-t-il le maître des bornes (STT natif contraint à ses fenêtres) ou l'inverse ?
4. **Gemma 4 (J4)** : variante (E2B/E4B), quantization int4, pré-packagé
   `react-native-executorch` vs export maison (doctrine catalogue), taille du contexte
   dialogue, format de prompt (template dans une classe Service, versionné).
5. **CREPE (J5)** : option A (step offline dédié) vs option B (live au fil de l'eau) ; tiny
   vs small ; périmètre exact des résumés persistés par tour.
6. **`speaker-arbitration` (J4)** : fréquence de déclenchement (à la demande, en fin de
   séance, après chaque pass speaker-attribution) et politique de re-arbitrage quand une
   nouvelle référence thérapeute (bimodale) change les labels.
7. **Ponctuation du STT natif (J3)** : alimente-t-elle l'onglet Transcription (fusion de
   texte) ou uniquement le prompt de J4 ?
