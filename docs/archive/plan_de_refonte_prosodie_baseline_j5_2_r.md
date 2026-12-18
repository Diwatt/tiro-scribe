# PLAN.md — Refonte Scientifique & Statistique de la Prosodie (J5.2-R)

> **Archivé le 18/12/2026 — exécuté partiellement.** Lots 1 et 3 implémentés (cf. commits
> prosody, dont `e5ba94ee`). Les lots 2 (simulation Monte-Carlo de l'habitude + implémentation
> 2b) et 4 (banc split-half, candidats DSP CPP/Alpha Ratio) restent ouverts et ne sont repris
> ni dans `docs/plan-prosodie-j5.md` ni dans `docs/prosody-missing.md` : ce document en garde
> la trace.


> **Statut** : Plan directeur d'implémentation (Backend / Pipeline / Banc de fidélité)  
> **Périmètre** : `src/Pipeline/Prosody/`, `src/Entity/`, `src/Repository/`, `src/Math/`, `src/DevConsole/`, `scripts/`  
> **Hors-périmètre strict (ne jamais modifier dans ce chantier)** : Lot UI de F. (`src/Screen/Encounter/*`), `docs/V1_ROADMAP.md`, `README.md`, `TODO.md`, `biome.json`, `.agents/skills`, `modules/device-status`, `src/Entity/Therapist.ts`.

---

## 0. Principes directeurs & invariants non-négociables

1. **« L'app mesure, elle n'interprète pas » (Neutralité clinique & MDR)**  
   Aucun seuil clinique absolu codé en dur (`SLOW_PACE_BELOW` interdit), aucun score émotionnel ou d'*arousal*, aucun verdict binaire prématuré avant stabilisation statistique de l'habitude.
2. **« Verify, Don't Trust » & Alignement eGeMAPS**  
   Toute mesure affichée doit passer un **test de fidélité intra-séance (split-half 1re moitié vs 2e moitié)** sur nos fixtures locales. Les définitions acoustiques s'alignent sur le standard **eGeMAPS** (Eyben et al.) lorsqu'il existe.
3. **Frontière de destruction audio (`AudioDestroyer` & invariant §4.3)**  
   Le fichier audio chiffré (`.dat`) est détruit définitivement dès que `StepGraph.isAudioConsumed` est vrai (fin de `ProsodyStep`, **avant** Gemma).
   - **Zéro trame brute persistée** en base (pas de blob `voiceFrames` permettant de reconstruire l'enveloppe de parole).
   - Toute grandeur nécessitant le PCM brut (RSB silence/parole, quantiles F0, candidats Lot B CPPS / Alpha Ratio) doit soit être résumée en scalaires/quantiles bornés pendant `ProsodyStep`, soit tourner dans un script offline sur fixtures WAV locales (Lot 4).
4. **Zéro PII dans les logs & exports de banc**  
   Compteurs, durées `ms`, ratios et métriques numériques uniquement — aucun verbatim, aucun chemin de fichier patient.
5. **Stratégie Git sur le worktree actuel**  
   Le worktree contient actuellement l'implémentation J5.2 initiale non commitée (`Statistics.ts`, `ProsodyMeasureAggregator`, `PatientProsodyBaselineLoader`, etc.). On **ne jette pas** cette base saine : le Lot 1 s'applique directement par-dessus, puis on pose des commits atomiques propres une fois chaque lot validé.

---

## 1. Diagnostic consolidé & Table de correspondance des mesures

### 1.1 Arbitrage mesure par mesure (Cible V1 révisée)

| Mesure initiale (J5.2 v0) | Diagnostic physique & statistique | Décision & Mesure cible (J5.2-R) | Lot | Besoin PCM (`.dat`) ? |
| :--- | :--- | :--- | :---: | :---: |
| **`Pace`** (mots/min du tour) | Mélange vitesse motrice d'élocution et pauses internes ; sensible au découpage lexical ASR. | **Remplacé par 2 mesures** : **`ArticulationRate`** (syllabes FR / s de phonation Silero) + **`PauseRatio`** & **`MedianPauseDuration`**. | Lot 3 | Non (`SpeechTurn` + `SpokenPhrase`) |
| **`LongPauses`** (compte brut $> 2\text{ s}$) | Dépend mécaniquement de la durée de la séance et du temps de parole patient. | **`LongPauseRate`** : nombre de pauses intra-prise $> 2\,000\text{ ms}$ (et $\le 30\,000\text{ ms}$) **par minute de parole patient**. | Lot 1 | Non (`SpokenPhrase`) |
| **`ResponseDelay`** (moyenne ASR) | Moyenne écrasée par un seul silence de 15 s ; horodatages Whisper imprécis ($\pm 200\text{--}400\text{ ms}$). | **Médiane + $p_{90}$ (ou IQR)** des latences Thérapeute $\to$ Patient, bornes recalées sur **Silero VAD** (`SpokenPhrase`), sur prises fusionnées. | Lot 1 & 3 | Non (`SpokenPhrase`) |
| **`TurnLength`** (durée segment ASR) | Mesure la segmentation interne de Whisper si deux segments consécutifs du même locuteur ne sont pas joints. | Calculé sur des **prises de parole fusionnées** (`MergedTurn` consécutifs du même locuteur, hors tours douteux). | Lot 1 | Non (`SpeechTurn`) |
| **`Overlaps`** (chevauchements ASR) | Whisper est mono-flux : les chevauchements observés sont des artefacts d'horodatage. | **Retiré en V1** (réintroduction conditionnée à `segmentation-3.0` en J4). | Lot 1 | Non |
| **`TalkTime`** (% parole patient) | Pertinent, mais pollué si les tours à faible pureté / `mixed-voices` sont inclus. | Conservé, calculé **uniquement sur les tours qualifiés** (hors `gray-band` / `mixed-voices`) + compteur d'exclusion exposé. | Lot 1 | Non |
| **`MedianPitch`** ($F_0$ 50–450 Hz) | La fenêtre fixe 50–450 Hz laisse passer les sauts d'octave de CREPE tiny ($110\text{ Hz} \to 220\text{ Hz}$). | **Double filtre** : bornes physio $[50, 450]\text{ Hz}$ puis rejet adaptatif hors $[\frac{1}{2}\tilde{F}_0, 2\tilde{F}_0]$ par locuteur sur la séance. | Lot 1 | Oui (déjà dans `ProsodyStep`) |
| **`PitchVariability`** (moyenne simple) | Les tours très courts (2–3 trames) bruitent la moyenne autant qu'un monologue de 40 s. | **Pondération par le nombre de trames voisées** (`nbFrames * voicedRatio`) + ajout de **`PitchRangeSemitones`** ($p_{10}\text{--}p_{90}$ séance en demi-tons). | Lot 1 & 3 | Oui (quantiles tour/séance) |
| **`Intensity`** (dBFS absolus) | Varie de $\pm 6\text{ dB}$ si le téléphone bouge de 30 cm ; compressé par l'AGC système (`MIC` / `.default`). | **`RelativeIntensityDb`** : écart médian/moyen $\Delta I = I_{\text{patient}} - I_{\text{therapist}}$ (dB) dans la même séance + pondération de la variabilité. | Lot 1 | Oui (déjà dans `ProsodyStep`) |
| **`isLowNoise`** (booléen couverture) | Nom trompeur : mesure la couverture de voisement, pas le bruit acoustique ambiant. | Renommé en **`hasSufficientVoiceCoverage`** (Lot 1), complété par un vrai **`SessionSnrDb` + `deviceModel`** en garde de baseline (Lot 3). | Lot 1 & 3 | Oui pour `SessionSnrDb` |

### 1.2 Mesures explicitement écartées (hors V1 / non affichées)
- **Jitter, Shimmer, HNR** : non robustes en parole continue à $1\text{--}2\text{ m}$ avec réverbération et AGC mobile.
- **Formants ($F_1/F_2$) & espace vocalique** : exigent un alignement phonétique forcé trop fragile en champ lointain.
- **Synchronie vocale Thérapeute $\leftrightarrow$ Patient** : littérature clinique contradictoire sur le sens d'interprétation (empathie vs détresse partagée).
- **Émotion catégorielle / Arousal** : hors périmètre réglementaire et clinique.

---

## 2. Lot 1 — Corrections des fondations (Domaine & Agrégation)

> **Règle d'exécution** : Audit court du schéma `SpeechTurn` (champs de pureté/attribution disponibles) $\to$ validation des noms $\to$ code + tests unitaires.

### 2.1 Filtrage de qualité d'attribution (« Tours qualifiés »)
- **Problème** : Un tour contenant les deux voix ou tombant dans la zone grise d'attribution injecte le $F_0$ du thérapeute dans la distribution du patient (erreur massive si homme/femme).
- **Action** :
  1. Inspecter les champs exacts produits par `speaker-attribution` sur `SpeechTurn` (ex. `speakerLabel`, score de similarité/confiance, flags `gray-band`, `mixed-voices`, `speakerPurity` ou locuteur `Uncertain`).
  2. Introduire une politique explicite `QualifiedTurnFilter` en amont de `EncounterProsodyAnalyzer` :
     - Exclure tout tour non attribué fermement ou sous le seuil de pureté existant du pipeline d'attribution.
     - Exposer dans le résultat (`EncounterProsodyReading` / `HabitStatus` / `EncounterExport.prosody`) les compteurs de transparence : `nbQualifiedTurns`, `nbExcludedUncertainTurns`.

### 2.2 Fusion en prises de parole réelles (`MergedSpeechTurn` / `ConversationalTurn`)
- **Problème** : Whisper découpe un monologue de 45 s en 6 `SpeechTurn` consécutifs `patient`. Sans fusion, `TurnLength` mesure la taille d'une fenêtre Whisper, les pauses inter-segments du même locuteur sont perdues, et `ResponseDelay` est biaisé.
- **Action** :
  1. Créer un value/acteur pur `ConversationalTurnMerger` qui fusionne les `SpeechTurn` consécutifs ayant le **même `speakerLabel` qualifié** (tant qu'aucun tour qualifié de l'autre locuteur ne s'intercale ; documenter le comportement lorsqu'un tour `Uncertain` s'intercale : couper la séquence pour ne pas fabriquer une fausse pause intra-tour contenant la voix du thérapeute !).
  2. Utiliser ces prises de parole fusionnées pour :
     - **`TurnLength`** (durée de la prise de parole fusionnée en secondes),
     - **`ResponseDelay`** (transition Thérapeute $\to$ Patient),
     - **Pauses intra-prise** (`TurnPauseFinder` opérant sur l'enveloppe de la prise fusionnée).

### 2.3 Recalage VAD & robustesse de `ResponseDelay` et `LongPauses`
- **`ResponseDelay`** :
  - Recaler la fin de la prise Thérapeute sur la fin de la **dernière `SpokenPhrase` (Silero VAD)** intersectant cette prise, et le début de la prise Patient sur le début de la **première `SpokenPhrase`** intersectant la prise Patient.
  - Remplacer la moyenne arithmétique par la **médiane** (en secondes) et calculer également le **$p_{90}$** (ou l'IQR $p_{75} - p_{25}$) de dispersion.
  - Ignorer les transitions négatives ou artéfactuelles et borner les silences aberrants ($> 30\text{ s}$ classés en rejet `Pause`, pas en latence de réponse).
- **`LongPauses`** $\to$ **`LongPauseRate`** :
  - Ramener le compte des pauses $> 2\,000\text{ ms}$ (et $\le 30\,000\text{ ms}$) **par minute de parole patient** :
    $$\text{LongPauseRate} = \frac{N_{\text{pauses} > 2\text{s}}}{\text{spokenMinutes}_{\text{patient}}}$$
  - Garde division par zéro : si $\text{spokenMinutes}_{\text{patient}} = 0$, mesure absente / `0`.

### 2.4 Retrait de `Overlaps`
- Retirer `ProsodyMeasureKind.Overlaps` de l'agrégateur backend (passage de 9 à 8 mesures au Lot 1).
- *Point d'attention frontière UI* : Ne **pas** modifier `src/Screen/Encounter/*` (lot de F.). Vérifier qu'aucun fichier suivi ou compilé par `tsc --noEmit` dans le lot UI en cours ne casse si `ProsodyMeasureKind` évolue (les types UI de F. ont leurs propres types `VoiceMeasureKind` découplés dans `src/Screen/Encounter/*` — le revérifier avant suppression).

### 2.5 Rejet adaptatif d'octave sur $F_0$ & pondération de `PitchVariability`
- **Filtre anti-octave en 2 passes par locuteur** :
  1. Passe 1 : conserver les tours voisés du locuteur dans la plage physiologique large $[50, 450]\text{ Hz}$ et calculer la médiane brute $\tilde{F}_{0,\text{raw}}$ (pondérée ou sur tours ayant au moins $M$ trames voisées).
  2. Passe 2 : rejeter dans `RejectedMeasure` (raison `PitchOctaveOrOutOfBounds`) tout tour dont `medianPitchHz` sort de $[\frac{1}{2}\tilde{F}_{0,\text{raw}},\, 2\tilde{F}_{0,\text{raw}}]$ (écart $> 12\text{ demi-tons}$).
  3. Recalculer `MedianPitch` final sur les tours survivants.
- **Pondération de `PitchVariability`** :
  - Pondérer `pitchDispersionSemitones` de chaque tour valide par son nombre estimé de trames voisées $w_i = \text{nbFrames}_i \times \text{voicedRatio}_i$ via `Statistics.weightedAverage`.

### 2.6 Intensité relative au thérapeute ($\Delta I$)
- Calculer l'intensité moyenne/médiane pondérée du patient $I_{\text{patient}}$ et celle du thérapeute $I_{\text{therapist}}$ (sur leurs tours qualifiés respectifs).
- Exposer **`RelativeIntensityDb`** :
  $$\Delta I_{\text{dB}} = I_{\text{patient}} - I_{\text{therapist}}$$
- Si la séance ne comporte pas assez de tours qualifiés côté thérapeute (ex. monologue ou $< 5$ tours voisés thérapeute), la mesure relative est marquée indisponible (`null` / `Missing` pour la baseline) plutôt que remplacée silencieusement par du dBFS absolu incompatible.
- Pondérer également `IntensityVariability` par `nbFrames`.

### 2.7 Nettoyage sémantique & neutralité
- Supprimer `SLOW_PACE_BELOW = 100`.
- Supprimer `MeasureTrendKind.Falling` et `MeasureTrendKind.Rising` (code mort).
- Renommer `isLowNoise` en **`hasVoiceCoverage`** (ou **`isVoiceCoverageSufficient`**) dans les values domaine (`HabitStatus`, `EncounterProsodyReading`) pour refléter exactement la règle ($\ge 80\,\%$ de tours mesurés et `voicedRatio` moyen $\ge 0{,}6$).

---

## 3. Lot 2 — Refonte statistique de « l'Habitude » (Simulation d'abord, code ensuite)

> **STOP OBLIGATOIRE** : Aucun code de production modifié dans `PatientProsodyBaselineLoader` / `HabitRange` tant que le tableau de simulation Monte-Carlo n'a pas été revu et l'arbitrage $(N_{\min}, k)$ validé.

### 3.1 Pourquoi la règle actuelle ($p_5\text{--}p_{95}$ à $N=5$) est mathématiquement défaillante
Pour $N$ variables aléatoires continues i.i.d. (état stationnaire du patient, zéro changement clinique réel), la probabilité qu'une $(N+1)$-ième observation tombe strictement en dehors de $[\min(X_1..X_N), \max(X_1..X_N)]$ vaut exactement :
$$P(\text{hors bande}) = \frac{2}{N + 1}$$
Pour $N = 5$, $P = \frac{2}{6} = 33{,}3\,\%$ par mesure ! Sur $M = 8\text{ à }9$ mesures, l'espérance du nombre de fausses alertes par séance est $\approx 2{,}7\text{ à }3{,}0$, et la probabilité d'avoir au moins une mesure hors bande dépasse **$96\,\%$** si indépendantes (et reste $> 80\,\%$ avec corrélations).

### 3.2 Script de simulation Monte-Carlo (`scripts/prosody-habit-sim.ts` ou équivalent local)
Construire un simulateur déterministe (PRNG seedé, $100\,000$ trajectoires patients stationnaires de 20 séances) modélisant :
1. **Distribution réaliste des mesures** : vecteur gaussien multivarié + variante à queues lourdes ($t$ de Student, $\nu = 5$, typique des mesures acoustiques bruitées).
2. **Matrice de corrélation réaliste entre familles de mesures** :
   - Bloc **Rythme/Temps** fortement corrélé ($|\rho| \in [0{,}5, 0{,}75]$ entre `ArticulationRate`, `PauseRatio`, `LongPauseRate`, `TurnLength`),
   - Bloc **Mélodie** modérément corrélé ($\rho \approx 0{,}35$ entre `MedianPitch`, `PitchVariability`, `PitchRangeSemitones`),
   - Bloc **Énergie** et **Latence** faiblement corrélés aux autres ($|\rho| \le 0{,}2$).
3. **Règles mises en compétition** :
   - **Règle R0 (actuelle)** : $p_5\text{--}p_{95}$ à $N = 5$, persistance $\ge 2$, `JointShift` naïf sur toutes les mesures.
   - **Règles R1..Rk (candidates)** : bande robuste **$\text{médiane} \pm k \cdot \text{MAD}_n$** (avec $\text{MAD}_n = 1{,}4826 \times \text{median}(|x_i - \tilde{x}|)$, plus un plancher d'échelle minimal $\epsilon_{\text{scale}}$ pour éviter $\text{MAD} = 0$ quand 50 % des valeurs sont identiques !), testées pour :
     - Fenêtre minimale d'activation : **$N_{\min} \in \{8, 10\}$** séances comparables (fenêtre glissante sur les $W$ dernières séances, ex. $W = 10\text{ ou }12$),
     - Facteur $k$ calibré sur la loi prédictive à petit échantillon (à $N=8\text{--}10$, l'incertitude sur l'estimation du MAD gonfle les queues : $k = 1{,}96$ ne donne **pas** 5 %, il faut tester $k \in \{2{,}5;\, 2{,}8;\, 3{,}0;\, 3{,}2;\, 3{,}5\}$ pour atteindre réellement $\le 5\,\%$ par mesure),
     - **`JointShift` orthogonalisé par familles** : exiger qu'au moins **2 familles acoustiques indépendantes** (ex. *Mélodie*, *Rythme/Pauses*, *Dynamique/Intensité*, *Interaction/Latence*) dérivent simultanément, interdisant qu'un simple ralentissement active `JointShift` via (`PauseRatio` + `LongPauseRate` + `TurnLength`).
4. **Livrable du Lot 2a (tableau comparatif)** :
   - Taux de fausse alerte par mesure et par séance (%).
   - Nombre moyen de mesures « hors habitude » par séance stationnaire et $P(\ge 1\text{ fausse alerte par séance})$.
   - Taux de faux « persistant ($\ge 2$ séances consécutives du même côté) ».
   - Taux de faux `JointShift`.
   - Puissance de détection (sensibilité) face à un vrai décalage clinique simulé de $1{,}5\sigma$ et $2{,}0\sigma$.

### 3.3 Implémentation Lot 2b (après validation du tableau)
- Remplacer dans `HabitRange` les bornes $p_5 / p_{95}$ par $\tilde{x} \pm k \cdot \max(\text{MAD}_n, \epsilon_{\text{kind}})$.
- Exposer systématiquement **l'écart chiffré signé** (en unité physique et/ou en multiple de MAD robuste) plutôt qu'un simple booléen.
- Relever `REQUIRED_ENCOUNTERS` à la valeur tranchée ($8$ ou $10$) : tant que $N < N_{\min}$, `HabitStatus` indique la progression (`3/8` ou `3/10`), les courbes historiques s'affichent, mais **aucun drapeau « hors habitude » ni `JointShift` n'est émis**.
- Restreindre `JointShift` aux familles orthogonales (`ProsodyMeasureFamily`).

---

## 4. Lot 3 — Nouvelles mesures « Lot A » & Gardes acoustiques de comparabilité

> **Point d'architecture critique** : Ce lot touche **à la fois** au calcul à la volée (syllabes, pauses) **et** à `ProsodyStep` / `TurnProsodyMetrics` (quantiles F0 et RSB de séance avant destruction du `.dat`). Toute addition de colonnes reste additive ou incrémente `dspVersion` (`prosody-dsp@2.0.0`).

### 4.1 Débit articulatoire (`ArticulationRate`) — remplacement de `Pace`
- **Définition (alignée RADAR-CNS / eGeMAPS)** : nombre de syllabes prononcées divisé par le **temps effectif de phonation** (en secondes), silences intra-tour exclus :
  $$\text{ArticulationRate} = \frac{N_{\text{syllabes}}}{\sum \text{durée}(\text{SpokenPhrase} \cap \text{Turn}) \text{ en s}} \quad [\text{syll/s}]$$
- **Compteur de syllabes du français (`FrenchSyllableCounter`)** :
  - Acteur pur déterministe sur le texte normalisé : comptage des noyaux vocaliques contigus (`[aeiouyàâäéèêëîïôöùûüÿœæ]+`), avec règles phonotactiques de base du français parlé (e muet final `-e`, `-es`, `-ent` verbal/pluriel non compté sauf monosyllabes type *je, me, te, le, ce, que*, terminaisons `-aient/-ait` = 1 noyau, minimum 1 syllabe par mot alphabétique).
  - Tests unitaires dédiés sur un corpus de phrases cliniques françaises (élisions *j'ai, l'impression, qu'on*, pluriels, nombres écrits en lettres).
- **Bornes physiologiques de rejet** : $[1{,}5;\, 9{,}0]\text{ syll/s}$ (le français conversationnel se situe typiquement autour de $4{,}0\text{--}5{,}5\text{ syll/s}$).

### 4.2 Ratio de pause (`PauseRatio`) & Durée médiane des pauses (`MedianPauseDuration`)
- Sur chaque prise de parole patient fusionnée (`MergedTurn` contenant $\ge 1$ `SpokenPhrase`) :
  - **Temps de phonation** $T_{\text{phon}}$ = somme des durées des `SpokenPhrase` incluses dans la prise.
  - **Temps de pause intra-prise** $T_{\text{pause}}$ = somme des gaps entre `SpokenPhrase` consécutives à l'intérieur de la prise (seuil minimal de pause acoustique : $\ge 150\text{ ms}$ pour ne pas compter les occlusions consonantiques `/p, t, k/` comme des pauses cognitives, $\le 30\,000\text{ ms}$).
  - **`PauseRatio`** (en % ou ratio $[0, 1]$) :
    $$\text{PauseRatio} = \frac{\sum T_{\text{pause}}}{\sum (T_{\text{phon}} + T_{\text{pause}})}$$
  - **`MedianPauseDuration`** (en ms ou s) : médiane de toutes les pauses intra-prise qualifiées ($\ge 150\text{ ms}$) de la séance.

### 4.3 Latence de réponse médiane & sa dispersion
- Finalisation du contrat de mesure issu du Lot 1 :
  - **`ResponseDelayMedian`** (s) : médiane des délais Thérapeute $\to$ Patient (bornes Silero VAD).
  - **`ResponseDelayDispersion`** (s) : écart interquartile ($p_{75} - p_{25}$) ou MAD (plus stable que $p_{90}$ quand une séance courte ne compte que 12 échanges ; le banc de fidélité du Lot 4 tranchera entre IQR et $p_{90} - p_{50}$).

### 4.4 Étendue de hauteur $p_{10}\text{--}p_{90}$ sur la séance (`PitchRangeSemitones`)
- **Contrainte §4.3 (zéro trame brute persistée)** : pour calculer le $p_{10}$ et le $p_{90}$ de $F_0$ sur *toute la séance* (après exclusion des tours douteux ou d'un changement de locuteur !) sans stocker la liste des trames de chaque tour :
  - **Solution compacte et exacte à $0{,}25\text{ demi-ton}$ près** (ou quantiles par tour) :
    - *Option 1 (recommandée, recalculable après réattribution d'un tour)* : stocker sur `TurnProsodyMetrics` deux scalaires supplémentaires `pitchP10Hz` et `pitchP90Hz` (ou un micro-histogramme fixe de bins de demi-tons sur $[50, 450]\text{ Hz}$, ~38 entiers `uint16`, qui ne permet **aucune** reconstruction temporelle de la parole mais donne les quantiles exacts de séance par simple addition des bins des tours patient qualifiés !).
    - *Option 2 (ultra-légère, zéro histogramme)* : estimer $p_{10}\text{--}p_{90}$ de séance par quantiles pondérés sur les $(p_{10}, p_{50}, p_{90})$ par tour pondérés par le nombre de trames voisées.
  - Conversion finale en demi-tons (référence eGeMAPS) :
    $$\text{PitchRangeSemitones} = 12 \log_2\left(\frac{F_{0, p_{90}}}{F_{0, p_{10}}}\right)$$
  - Appliquer le même filtre anti-octave $[\frac{1}{2}\tilde{F}_0, 2\tilde{F}_0]$ avant le calcul de $p_{10}$ et $p_{90}$.

### 4.5 Garde acoustique de comparabilité : RSB de séance (`SessionSnrDb`) + Modèle d'appareil (`deviceModel`)
- **Pourquoi** : Une séance enregistrée fenêtre ouverte (travaux, VMC forte) ou après changement de téléphone/tablette fausse l'énergie, le voisement CREPE et le VAD. Elle doit être visible sur la séance mais **exclue de la baseline d'habitude**.
- **Où et comment mesurer `SessionSnrDb` (avant `AudioDestroyer`)** :
  - Dans `ProsodyStep` (qui détient déjà le `RecordingSampleReader` sur le PCM brut déchiffré) :
    1. **Niveau parole ($L_{\text{speech}}$)** : médiane (ou moyenne énergétique RMS en dBFS) sur les trames voisées / régions `SpokenPhrase`.
    2. **Plancher de bruit ($L_{\text{noise}}$)** : $p_{10}$ ou médiane des niveaux RMS (en dBFS, fenêtres de $20\text{--}50\text{ ms}$) échantillonnés **strictement dans les régions de non-parole Silero VAD** (avec une marge de garde de $\pm 200\text{ ms}$ autour de chaque `SpokenPhrase` pour éviter les queues de réverbération et les respirations d'attaque).
    3. **RSB estimé** :
       $$\text{SessionSnrDb} = L_{\text{speech, dBFS}} - L_{\text{noise, dBFS}}$$
       *(Note physique : sous AGC lent, le bruit dans les longs silences peut être légèrement remonté par le gain automatique ; cela rend l'estimateur **conservateur**, ce qui est souhaitable pour une garde de qualité. Le Lot 4 vérifiera sa stabilité).*
- **Où persister ces métadonnées séance (`EncounterAcousticEnvironment` ou colonnes dédiées)** :
  - Table additive légère par `encounterId` (ex. `EncounterProsodyContext` / `EncounterAcousticQuality` : `encounterId`, `snrDb`, `noiseFloorDbfs`, `speechLevelDbfs`, `deviceModel`, `dspVersion`), remplie à la fin de `ProsodyStep` juste avant que `AudioDestroyer` ne détruise le `.dat`.
  - Capture de `deviceModel` via les infos device déjà présentes dans l'app (identifiant matériel non nominatif, ex. `Pixel 10a` / `iPad8,11` — jamais le nom Bluetooth ou le nom d'hôte utilisateur contenant potentiellement le prénom du praticien !).
- **Intégration dans `PatientProsodyBaselineLoader`** :
  - Critères cumulatifs d'éligibilité d'une séance antérieure dans l'habitude :
    1. Même `patientId`, `createdAt` strictement antérieur,
    2. Même `dspVersion` + `modelVersion`,
    3. **Même `deviceModel`** que la séance évaluée (si renseigné),
    4. **`snrDb >= MIN_COMPARABLE_SNR_DB`** (seuil calibré au Lot 4, typiquement $12\text{--}15\text{ dB}$),
    5. Couverture vocale minimale ($\ge 10$ prises qualifiées ou $\ge 3\text{ min}$ de phonation patient, $\ge 50\,\%$ voisés).

---

## 5. Lot 4 — Banc de fidélité Split-Half & Candidats Lot B (`CPP`, `Alpha Ratio`)

> **Principe** : « Une mesure qui bouge de 20 % entre deux moitiés de la même séance quand l'état de base est comparable n'a pas sa place dans une bande d'habitude. »  
> **Confidentialité** : Scripts 100 % locaux sur nos fixtures audio de test, aucune requête réseau, zéro verbatim dans le rapport.

### 5.1 Corpus de fixtures locales
1. `psycho_tcc_16k.wav`
2. `entretien_clinique_lea_16k.wav`
3. `podcast_16k.wav`

*(Note : En conditions réelles d'un entretien clinique, un patient peut légitimement évoluer entre la minute 5 et la minute 40 ; en plus du split-half temporel strict **Moitié 1 vs Moitié 2** exigé par le cahier des charges, le script pourra calculer en colonne bonus le **split-half pair/impair** sur les prises de parole — prises paires vs prises impaires — qui isole purement l'erreur de mesure instrumentale de la vraie dérive clinique au fil de l'entretien !)*

### 5.2 Implémentation des 2 candidats DSP « Lot B » (dans un module DSP pur réutilisable)
1. **Alpha Ratio (eGeMAPS)** :
   - Sur chaque trame voisée (fenêtre de Hamming $20\text{--}25\text{ ms}$, FFT à $16\text{ kHz}$ $\to$ Nyquist à $8\text{ kHz}$, couvrant intégralement la bande haute $[1\,000, 5\,000]\text{ Hz}$) :
     $$\alpha_{\text{dB}} = 10 \log_{10}\left(\frac{\sum_{f \in [1000, 5000\text{ Hz}]} |X(f)|^2}{\sum_{f \in [50, 1000\text{ Hz}]} |X(f)|^2 + \epsilon}\right)$$
   - Agrégat tour : moyenne énergétique/arithmétique sur les trames voisées ; agrégat séance : médiane/moyenne pondérée par les trames voisées.
   - *Propriété clé* : invariant à un gain large bande d'AGC.
2. **CPP / CPPS (*Smoothed Cepstral Peak Prominence*, Hillenbrand / Maryn)** :
   - Sur les trames voisées : spectre de log-puissance $\to$ IFFT (cepstre réel) $\to$ lissage temporel et quéfrentiel léger $\to$ recherche du pic fondamental dans la plage quéfrentielle correspondant à $[60, 350]\text{ Hz}$ (soit $2{,}85\text{--}16{,}7\text{ ms}$, échantillons $46\text{--}267$ à $16\text{ kHz}$) $\to$ hauteur en dB de ce pic au-dessus de la droite de régression linéaire du cepstre entre $1\text{ ms}$ et la fin de fenêtre.

### 5.3 Métriques évaluées dans le rapport Split-Half
- **Toutes les mesures J5.2-R (Lots 1 + 3)** : `MedianPitch`, `PitchVariability` (pondérée), `PitchRangeSemitones` ($p_{10}\text{--}p_{90}$), `RelativeIntensityDb` ($\Delta I$), `IntensityVariability`, `ArticulationRate`, `PauseRatio`, `MedianPauseDuration`, `LongPauseRate`, `ResponseDelayMedian`, `ResponseDelayDispersion`, `TalkTime`, `TurnLength`, `SessionSnrDb`.
- **Anciennes versions (pour prouver le gain)** : `Pace` brut, `ResponseDelay` moyen ASR, `PitchVariability` non pondérée, `Intensity` dBFS absolue.
- **Candidats Lot B** : `AlphaRatioDb`, `CppsDb`.

### 5.4 Format du rapport factuel (Tableau Markdown, zéro interprétation clinique)
Pour chaque fixture et chaque mesure :
- Valeur **1re moitié** ($H_1$), valeur **2e moitié** ($H_2$),
- Écart absolu $|H_2 - H_1|$ et **écart relatif symétrique** $\frac{|H_2 - H_1|}{(|H_1| + |H_2|)/2}$ (ou écart en demi-tons / dB pour les échelles logarithmiques où un pourcentage sur des dBFS négatifs n'a aucun sens mathématique !),
- Bonus : écart **Pair / Impair** (erreur instrumentale pure),
- Statut de stabilité factuel ($\le 10\,\%$, $10\text{--}20\,\%$, $> 20\,\%$).

> **Critère de promotion du Lot B en production** : `CppsDb` et/ou `AlphaRatioDb` ne sont ajoutés à `TurnProsodyMetrics` + `ProsodyStep` que si leur stabilité split-half sur les 3 fixtures valide le seuil et surpasse ou complète utilement `RelativeIntensityDb`.

---

## 6. Lot 5 (Backlog V1.1 / J5.3 — Hors chemin critique immédiat)

À n'ouvrir **qu'après** validation E2E sur Pixel 10a & iPad des Lots 1 à 4 :
1. **Événements paralinguistiques non-verbaux (`YAMNet` LiteRT/ONNX ~1,5–4 Mo)** : détection horodatée avant `AudioDestroyer` des événements gommés par Whisper (*Sigh, Crying/sobbing, Laughter, Throat clearing*) sur les fenêtres ciblées (gaps VAD énergétiques / tours à faible confiance).
2. **Remplacement opportuniste de `CREPE tiny` par `SwiftF0` (~380 Ko ONNX)** : uniquement si la mesure de latence réelle de `ProsodyStep` sur le Pixel 10a montre un goulot CPU/thermique ou trop d'erreurs d'octave en bruit ambiant.
3. **Réintroduction de `Overlaps`** : branchée sur `segmentation-3.0` (chantier J4), en séparant *backchannels coopératifs* ($< 800\text{ ms}$) et *interruptions*.

---

## 7. Séquence d'exécution, Gates & Découpage Git

Chaque lot suit strictement le cycle : **Proposition courte $\to$ Go utilisateur $\to$ Code + Tests $\to$ Gates $\to$ Commit atomique**.

### Gates obligatoires à chaque lot
- `pnpm tsc --noEmit`
- `ast-grep scan --min-severity error` / `pnpm naming:check`
- `pnpm jest` (suite complète)
- `pnpm proof:bundle` (dès que `src/DevConsole/` est touché)

### Séquence de commits cible
1. **Commit 1 (Socle J5.2 consolidé + Lot 1 — Fondations)**  
   `feat(prosody): measure encounter prosody on qualified merged turns`  
   *(Inclut `Statistics.ts`, filtrage des tours douteux, fusion des prises consécutives, `ResponseDelay` médian/dispersion sur bornes Silero VAD, `LongPauseRate` par minute, retrait `Overlaps`, rejet d'octave adaptatif, pondération par trames voisées, `RelativeIntensityDb`, nettoyage `SLOW_PACE_BELOW` / `Falling` / `Rising` / `hasVoiceCoverage`).*
2. **Étape 2a (Sans commit prod — Simulation Lot 2)**  
   Exécution du simulateur Monte-Carlo $\to$ revue du tableau de fausses alertes $\to$ arbitrage $(N_{\min}, k, \text{familles JointShift})$.
3. **Commit 2 (Lot 2b — Habitude robuste)**  
   `feat(prosody): replace percentile habit bounds with calibrated mad bands`  
   *(`HabitRange` médiane $\pm k \cdot \text{MAD}_n$, $N_{\min} \in \{8, 10\}$, écart chiffré, `JointShift` sur familles orthogonales, tests statistiques).*
4. **Commit 3 (Lot 3 — Mesures Lot A & Garde RSB/Device)**  
   `feat(prosody): add articulation rate, pitch range, pause metrics and snr baseline guard`  
   *(`FrenchSyllableCounter`, `ArticulationRate`, `PauseRatio`, `MedianPauseDuration`, `PitchRangeSemitones` $p_{10}\text{--}p_{90}$, `SessionSnrDb` + `deviceModel` dans `ProsodyStep` & `PatientProsodyBaselineLoader`, mise à jour `EncounterExport.prosody`).*
5. **Étape 4 (Banc de fidélité Lot 4 + Décision Lot B)**  
   Exécution locale sur `psycho_tcc_16k`, `entretien_clinique_lea_16k`, `podcast_16k` $\to$ tableau split-half (Moitié 1/2 + Pair/Impair) incluant `CPP` et `AlphaRatio` $\to$ décision d'intégrer ou non le Lot B avant le run E2E Pixel 10a + iPad.
6. **Validation E2E physique (Pixel 10a + iPad)**  
   Run complet sur `podcast_16k` : vérification de la latence `ProsodyStep`, de la destruction effective du `.dat` **avant** Gemma, et inspection de `EncounterExport.prosody`.

---

## 8. Checklist des points à vérifier lors de l'audit initial du Lot 1 (5 min, lecture seule)

Avant d'écrire la première ligne du Lot 1, vérifier dans le repo :
- [ ] Quels champs exacts sur `SpeechTurn` portent la qualité d'attribution (`speakerLabel`, confiance, flags `gray-band` / `mixed-voices` / `speakerPurity`) ?
- [ ] Comment `ConversationalTurnMerger` doit-il traiter un tour `Uncertain` intercalé entre deux tours `Patient` ? *(Règle sûre par défaut : couper la fusion pour ne jamais absorber une intervention non identifiée du thérapeute dans une pause patient).*
- [ ] Aucun fichier compilé du repo en dehors du lot non commité de F. ne dépend-il de `ProsodyMeasureKind.Overlaps` ou `isLowNoise` ?
- [ ] Quelle API interne fournit déjà l'identifiant matériel générique de l'appareil (`deviceModel` sans PII) pour le Lot 3 ?