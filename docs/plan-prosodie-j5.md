# Plan J5 — Prosodie et psychiatrie computationnelle

> **Mis à jour le 10/12/2026.** Spécification du jalon J5 de la V1. Invariants
> d'architecture : `docs/app_design_architecture.md` § 7. Ordre du pipeline :
> `docs/V1_ROADMAP.md` § 3. Mesures CREPE : `docs/LIVE_PIPELINE.md` § 7.

> **Statut (18/12/2026)** : J5 est implémenté dans le pipeline (`ProsodyStep`, mesures
> par tour, comparaison à l'habitude du patient, onglet Voix). Ce document reste la
> spécification de référence ; les écarts restants sont suivis dans
> `docs/prosody-missing.md`.

Conventions : **[VÉRIFIÉ]** = présent dans le code ou mesuré · **[CIBLE]** =
décision de conception · **[À MESURER]** = hypothèse à trancher.

---

## 1. Positionnement clinique

J5 est le **différenciateur cœur de la V1**, mais il reste un **outil d'aide à
l'observation** :

- il produit des **marqueurs acoustiques et temporels objectifs** ;
- il ne produit **aucun diagnostic**, aucun score de dépression, aucune étiquette
  psychiatrique ;
- l'interprétation reste **100 % au clinicien**.

L'app mesure et signale des changements. Elle ne remplace pas le jugement humain.

## 2. Approche longitudinale

Une valeur absolue isolée est cliniquement faible. Chaque séance est comparée à la
**ligne de base propre du patient** :

- identification du patient par `PatientMatcher` / empreinte vocale existante ;
- agrégation sur l'historique multi-séances du même patient ;
- indicateurs présentés comme des **écarts à la ligne de base** (Δ), jamais comme des
  « scores » ou des labels.

Une séance sans valeur exploitable est un **résultat** (« pas assez de parole
mesurable »), pas un silence.

## 3. Trois familles de marqueurs

### 3.1 Mélodie et hauteur (CREPE)

| Marqueur | Définition | Note |
|---|---|---|
| **F0 médiane** | médiane des trames voisées du tour | en Hz, et en demi-tons par rapport à la baseline |
| **Dispersion F0** | IQR ou écart-type **en demi-tons** | indépendant du sexe et du registre |
| **Étendue mélodique** | p5–p95 en demi-tons | contour expressif du tour |
| **Stabilité intra-tour** | variation locale / ruptures de registre | utile aussi au renfort diarisation |

### 3.2 Rythme et latence (Silero VAD + timings de mots)

| Marqueur | Définition | Source |
|---|---|---|
| **Latence de réponse** | fin du tour clinicien → début du tour patient | bornes de `SpeechTurn` |
| **Débit articulatoire** | mots/s hors pauses | texte + timings de mots |
| **Pauses intra-tour** | fréquence et durée médiane | VAD + timings |
| **Ratio de parole** | temps patient / temps clinicien | bornes de tours attribués |
| **Chevauchements** | tours qui se recouvrent | attribution + bornes |

### 3.3 Dynamique et qualité vocale (DSP léger, sans modèle ML)

| Marqueur | Définition | Extension ultérieure |
|---|---|---|
| **Variabilité d'intensité** | RMS en dB, dispersion par tour | jitter / shimmer |
| **Ratio voisé / non voisé** | trames voisées ÷ trames totales | HNR, CPP, formants |

Ces mesures sont du **DSP sur PCM**, pas un modèle de ML : elles restent dans le
budget CPU et ne chargent aucun modèle.

## 4. Invariant données

**`ProsodyMetrics` est calculé avant `AudioDestroyer` et persisté par tour/segment.**

Conséquences :

1. L'audio chiffré peut être détruit juste après `ProsodyStep`.
2. Une correction manuelle de locuteur dans l'UI recalcule **instantanément** les
   agrégats de l'onglet Prosodie depuis les métriques persistées, sans audio.
3. Les métriques brutes full-rate ne sont pas conservées : seuls les résumés par tour
   et les agrégats utiles le sont. Une fois l'audio détruit, rien de lourd ne survit
   sans usage défini.

### Écart de schéma à combler

L'entité actuelle `ProsodyMetrics` est **une par encounter** et porte
`voiceFrames: VoiceFrame[]` ; son commentaire parle encore d'analyse « server-side »
(à corriger dans le code en J5, hors de cette passe documentaire). La cible J5 est une
**ligne par tour/segment** avec au minimum :

- `speechTurnId` / `segmentId` (clé de recalcul après correction de locuteur) ;
- `speakerLabel` au moment du calcul ;
- métriques des trois familles ;
- `modelName` / `modelVersion` et version de l'algorithme DSP ;
- bornes ms et indicateur de qualité (`nbFrames`, `voicedRatio`, couverture).

Le choix exact — nouvelle entité `TurnProsodyMetrics` ou extension de
`ProsodyMetrics` — se tranche à l'ouverture de J5, avec une **migration versionnée**
si une table existante change (règle M0). Aucune migration de données n'est nécessaire
avant la release.

## 5. Place dans le pipeline

Ordre canonique (`docs/V1_ROADMAP.md` § 3) :

```
… → asr → diarisation + speaker-attribution → prosody → AudioDestroyer → arbitration J4 → …
```

`ProsodyStep` tourne **après** `SpeakerAttributionStep` : les métriques sont calculées
par tour **attribué** (patient / clinicien). Il s'exécute **avant** la destruction de
l'audio, qui ne doit jamais le précéder.

Options écartées pour la V1 :

- **Prosodie live** pendant la capture : repoussée ; elle ajoute du travail thermique
  et ne sert pas le recalcul après correction de locuteur.
- **Prosodie avant l'ASR** : ne permet pas les métriques par tour attribué.

## 6. Validation

Sur `podcast_16k` et les fixtures cliniques locales :

- **parité device / desktop** contre `torchcrepe` : écart médian en cents (référence
  tones du 05/11 : 0,35 %) ;
- **coût** : RAM et temps par fenêtre mesurés, journalisés dans `metrics.jsonl`
  (bench-metrics-v1) ;
- **couverture** : `ProsodyMetrics` peuplée pour chaque tour attribué, taille de ligne
  bornée ;
- **recalcul** : correction manuelle d'un locuteur → agrégats recalculés sans audio,
  résultat identique au calcul initial sur les mêmes trames ;
- **renfort diarisation / J4** : les phrases courtes ambiguës (marge < 0,03) gagnent
  des arbitrages corrects via les signaux prosodiques [À MESURER après J4] ;
- **non-régression** : aucun changement du texte, aucune donnée PII dans les logs.

## 7. Points ouverts

1. **Granularité** : tour seul vs fenêtre de dialogue vs segment VAD pour les pauses
   et chevauchements.
2. **Baseline** : nombre minimal de séances comparables (5 ?) et fenêtre temporelle.
3. **Qualité vocale** : garder jitter/shimmer/HNR en V1 ou les repousser après la
   sortie de `AudioDestroyer` (ils exigent le PCM brut).
4. **UI** : affichage en Δ par rapport à la baseline, sans seuil « normal / anormal »
   implicite.
