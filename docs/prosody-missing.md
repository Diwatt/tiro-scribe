# Prosodie — ce qui manque pour remplir l'onglet Voix

L'onglet Voix (maquette « C · lisible d'abord ») est intégré. Il lit `EncounterProsodyComparison` à travers `VoiceReadingBuilder` (`src/Screen/Display/`).

> **Triage (18/12/2026)** : §1 soldé par `e5ba94ee` (NoisyRoom/OtherDevice et verdict Processing désormais affichés). §2 partiellement soldé (`PatientHabitHistoryLoader` expose l'historique ; la série complète date/valeur/bande reste à brancher côté écran). §3–§8 inchangés. La liste ci-dessous est ce dont l'écran a besoin et que le modèle ne fournit pas encore. Tant qu'une donnée manque, l'écran se contente de ne pas afficher la partie correspondante : il ne plante pas.

## 1. Les raisons de non-comparabilité de la séance

- **Écran :** carte « Cette séance n'est pas comparée » (`NotComparableVoiceReading.issues`).
- **Aujourd'hui :** seule « Pas assez de parole du sujet » est détectée. Elle vient de `HabitStatus.hasSufficientVoicedCoverage` et des minutes de parole.
- **Il faut :** le rapport doit porter le bruit et l'appareil de la séance courante. Il suffit d'ajouter `signalToNoiseDb` et `deviceModel` (déjà en base dans `EncounterAcousticQuality`) au rapport ou à `HabitStatus`, avec la même règle que `PatientProsodyBaselineLoader` :
  - bruit sous `MIN_COMPARABLE_SIGNAL_TO_NOISE_DB` → `VoiceComparabilityIssue.NoisyRoom` ;
  - appareil différent de celui de l'habitude → `VoiceComparabilityIssue.OtherDevice`.
- **À trancher :** que compte-t-on comme « appareil de l'habitude » ? L'appareil majoritaire des séances de référence ?

## 2. L'historique chiffré d'une mesure

- **Écran :** détail d'un changement, carte « Ses dernières séances » ; plus tard la fiche sujet (C3) et ses petites courbes.
- **Aujourd'hui :** `ProsodyMeasure.recent` ne donne que des marques (dans / hors / absente). L'écran les affiche en barrette.
- **Il faut :** pour chaque mesure, la série des séances de référence : date, valeur, comparable ou écartée (avec la raison), et la bande d'habitude à chaque séance. C'est ce qui permet la vraie courbe de la maquette (bande grise, point du jour).
- **Où :** `PatientHabitHistoryLoader` lit déjà ces séances. Il suffit de les exposer au lieu de les réduire à des marques.

## 3. Les moments de la séance

- **Écran :** carte « Quand dans la séance » et le lien « Voir ces moments dans la transcription ». Elles sont dans la maquette, pas encore dans le code.
- **Il faut :** pour les mesures d'événements (longues pauses, délais de réponse), les instants dans la séance (début, durée) et l'identifiant de la prise de parole concernée.
- **Où :** les pauses sont trouvées par `TurnPauseFinder` puis réduites en compte. Il faut les garder, ou les relire.

## 4. La fiabilité intra-séance

- **Écran :** ligne « Fiabilité (1re · 2e moitié) » des chiffres techniques, retirée pour l'instant.
- **Il faut :** la mesure recalculée sur chaque moitié de séance, pour voir si l'écart tient sur toute la séance ou vient d'un passage.

## 5. Les seuils de l'échelle léger · net · fort

- **Aujourd'hui :** l'écart est la distance à la médiane rapportée à la demi-largeur de la bande (1 = bord de la bande). Les seuils sont posés à la main dans `VoiceReadingBuilder` :
  - `CLEAR_GAP_FROM = 1.5` ;
  - `STRONG_GAP_FROM = 2`.
- **Il faut :** calibrer ces seuils sur de vrais historiques de patients.

## 6. Le coût et la persistance du rapport

- **Aujourd'hui :** `EncounterScreenState` appelle `EncounterProsodyComparator.compare` à chaque ouverture de la fiche, et à chaque fin de passe du pipeline. Ce calcul relit la base et l'historique.
- **À décider :** soit persister le rapport à la fin de l'étape prosodie et le relire, soit le garder tel quel si c'est assez rapide sur l'appareil. À mesurer.

## 7. Ce que l'écran n'affiche plus, volontairement

- **`JointShift`** (écarts simultanés dans des familles indépendantes) : la maquette C n'en parle pas. À trancher : on l'ajoute dans la phrase de tête (« dans 2 aspects indépendants ») ou on le laisse au calcul.
- **`rejected`** (valeurs écartées par le contrôle qualité) : n'est plus montré. Il pourrait aller dans les chiffres techniques.
- **Courbes de séance** (`pitch`, `articulation`, `intensity` en `ProsodyTrack`) : plus affichées dans l'onglet. Elles pourront servir au détail ou à la fiche sujet.

## 8. La fiche sujet (C3)

Elle n'est pas encore codée. Elle a besoin du point 2 pour toutes les mesures du patient, plus un état côté `PatientSheetState`.
