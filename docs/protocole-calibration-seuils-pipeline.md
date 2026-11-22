# Protocole de calibration des seuils pipeline (passe device)

Pourquoi : les seuils du budget de calcul portés `[TO BE CALIBRATED ON DEVICE]` / `[TO CALIBRATE]`
sont posés à la main (arbre de décision dans `docs/plan-compute-budget.md`). La passe device les
cale par mesure avant tout réglage au jugé — le drain mesuré « % batterie consommé par fenêtre par
rythme » est la donnée qui calera les seuils batterie. L'environnement d'un run suit
`docs/protocole-bench-device.md` (thermique, radio, câble, repos) ; ce protocole couvre ce qu'on
mesure et comment on décide. Document de protocole : aucun run n'est lancé tant que F. ne l'ordonne.

## Pré-conditions

1. **Device physique Pixel obligatoire** : l'émulateur n'a ni batterie ni thermique réelles —
   aucune mesure de ce protocole ne vaut sur émulateur.
2. **`pnpm dev report` vert** avant chaque jour de mesure : RAM libre du Mac, Metro, adb reverse,
   models/fixtures, batterie/thermique du device.
3. **Check-list environnement complète** de `docs/protocole-bench-device.md` : démarrage
   < 30,0 °C (`pnpm dev cool 30`), radio au repos, câble données (pas charge rapide), 15-20 min
   de repos avant le run, replug USB → re-poser `adb reverse`.
4. **Runs de drain sur batterie** : le câble charge et fausse le niveau — pour les mesures
   batterie, le téléphone débranché (les relevés thermiques de début/fin restent requis : un run
   sur batterie chauffe plus vite, et le drain % dépend du régime thermique).
5. **Une seule tâche lourde à la fois** (`scripts/HeavyTask.ts`) ; processus frais avant chaque
   run (force-stop, relance).
6. **Séance de référence fixe** : même enregistrement, même nombre de fenêtres ASR — c'est ce qui
   rend les rythmes comparables entre eux.

## Ce qu'on mesure

### 1. % batterie par fenêtre et par rythme — la donnée clé

Un run **par rythme** (Full / Normal / Gentle), sur batterie, device reparti froid (< 30,0 °C) à
chaque fois. Pour chaque run :

- **Niveau début / fin de run** : le niveau est déjà lu par le pipeline
  (`SystemDeviceStateReader` lit `batteryLevel` via expo-battery, 0-1, `null` si inconnu).
  Relevé croisé `adb shell dumpsys battery` (ligne `level`, et `Charge counter` en µAh — la
  consommation réelle est plus fine que le pourcentage).
- **Par fenêtre** : le câblage reste à faire — écrire la métrique via `new BenchMetricsWriter(runId,
  filePath).record(metric, value, unit, labels)` (DevConsole), une entrée par (rythme, fenêtre), cumul du drain du run,
  labels `{ pace, model }`. Flush en fin de run (`writer.flush()`), archive via
  `pnpm dev card` / `pnpm dev pull`.

La mesure produit l'**autonomie de transcription par rythme** : fenêtres transcrites par point de
batterie. C'est cette courbe qui tranche les quatre seuils batterie — décision F. sur les nombres,
pas au jugé.

### 2. Seuils batterie (`PaceRules`) — posés 0,5 / 0,5 / 0,2 / 0,1

| Constante | Valeur posée | Question que la mesure doit trancher |
|---|---|---|
| `BATTERY_RESERVED_FOR_RECORDING_LEVEL` | 0,5 | À partir de quel niveau de départ une session (enregistrement + transcription) tient sans couper : drain d'une session type ÷ courbe du § 1 |
| `BATTERY_DOWNGRADE_LEVEL` | 0,5 | Sous quel niveau on accepte un palier de moins (Normal → Gentle), vu l'autonomie restante par rythme |
| `BATTERY_LOW_LEVEL` | 0,2 | Où la pipeline pause : valider la pente réelle du bas de jauge aux abords du seuil (le pourcentage n'y est pas linéaire) |
| `BATTERY_CRITICAL_LEVEL` | 0,1 | Le refus du mode « maintenant » : même validation de pente, marge au-dessus de l'extinction |

### 3. `UNIT_SLICE_MS` (`VadStep`) — posé 60 000 ms

La tranche d'audio couverte par une unité VAD. Deux contraintes opposées : assez longue pour que
l'overhead par unité (framer + VAD sur le chunk, bookkeeping du budget) reste négligeable, assez
courte pour que le duty cycle s'applique vraiment entre tranches (une tranche trop longue lisse le
rythme). Méthode : runs A/B/C à 30 / 60 / 120 s sur la séance de référence, comparer la durée
totale du run et les pauses réellement consultées (réponses du budget dans les logs) ; garder la
plus grande tranche où le duty cycle reste visible dans la durée totale.

### 4. `ESTIMATED_RAM_BYTES` — posés Asr 1,6 Go / SileroVadModel 64 Mo

L'estimation sert au `ModelCache` : trop basse, le cache admet une combinaison de modèles que
lmkd tue ; trop haute, il décharge trop tôt. Mesure : `VmHWM` / `VmRSS` du process
(`pnpm dev mem`, ou `/proc/<pid>/status`) à quatre points — avant chargement, après chargement du
VAD seul, après chargement de l'ASR seul, les deux ensemble. Critère : estimation ≥ RSS observé au
point le plus haut + marge (la marge se fixe avec F. à la lumière des mesures, pas avant).

## Format et analyse

- **bench-metrics-v1** : une métrique = une ligne `metrics.jsonl` (`run_id`, `metric`, `value`,
  `unit`, `labels`), un `meta.json` à côté (device, modèles + MD5, protocole, thermique).
- **Analyse : DuckDB uniquement**, recettes SQL versionnées dans `tools/bench/README.md` — si une
  requête manque (drain par fenêtre, autonomie par rythme), l'ajouter aux recettes. Jamais de
  script d'analyse ad hoc, jamais de jq/grep manuel sur `metrics.jsonl`.
- Signature de throttle à joindre à chaque rapport (héritée du protocole bench) : temps d'encode
  de la première et de la dernière fenêtre — une hausse > 30 % en fin de run signale le régime
  throttlé.

## Ce que la passe décide — et ne décide pas

- Elle **produit les nombres** ; les seuils restent `[TO CALIBRATE]` dans le code jusqu'à la
  décision de F. Un changement de seuil = un commit dédié citant les mesures qui le justifient.
- **Hors périmètre** : `GENTLE_FACTOR` / `NORMAL_FACTOR` / `MAX_PAUSE_MS`
  (`DutyCyclePause`) et `HEADROOM_DOWNGRADE_THRESHOLD` (`DeviceStrainSlowdown`) sont des
  choix de design, pas calibrés par cette passe.
