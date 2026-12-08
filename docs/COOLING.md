# Throttle — le guichet du pipeline, conscient de l'état du device

Statut : implémenté (lot du 04/12, décision F.). Le sous-domaine `ComputeBudget` devient
`Throttle` (dossier `src/Pipeline/Throttle/`) ; chaque classe y dit immédiatement si elle
est une **donnée** (ce qu'elle décrit) ou un **acteur** (ce qu'elle mesure, calcule ou
orchestre) — terminologie § 8. Sa conception interne est refondée autour d'une machine à
états explicite (§ 5) après la revue des défauts de cycle de vie (§ 6). Le volet thermique
remplace le plan « CoolingDelay » du 03/12 : l'estimateur y survit comme anti-rebond de la
sonde, re-ancré à 8 s. Le fix du crash « mauvais mot de passe » du 03/12 vit dans
`src/Security/Cryptography.ts` — hors du périmètre de ce document.

---

## 1. Le constat : 3,7 min/segment à 31,8 °C, sans throttling matériel

Constat bench du 02/12 (Pixel 10a, 31,8 °C au démarrage) : cadence réelle ~3,7 min/segment
mur, composée de waits `thermal-headroom-low` + `cooldown-pause`. Cause exacte, établie le
04/12 par audit de la stack :

1. **`DeviceStrainMonitor.HEADROOM_DOWNGRADE_THRESHOLD = 0.35` (alors 0,35) est
   sous-calibré.** La spec AOSP (`PowerManager.getThermalHeadroom`) : la valeur est la
   *fraction de l'enveloppe thermique consommée avant le seuil SEVERE* (1.0 = SEVERE),
   **0.0 ne correspond à aucun état ni température particulière**, et un headroom réel de
   0.75 peut coexister avec `THERMAL_STATUS_NONE`. À 0.35, un Pixel à 32 °C est classé
   strainé en permanence → pace Gentle → pause ×1.0.
2. **Double déclenchement sur l'estimé iOS.** Le headroom iOS n'existe pas : estimé par
   paliers depuis le niveau (`fair` → 0.4). 0.4 > 0.35 → la règle se déclenchait sur une
   valeur dérivée du niveau, déjà couverte par les portes de niveau.
3. **Cooling = 60 s fixes, aveugle.** Une porte thermique dormait 60 s quoi qu'il arrive.
4. **La pause duty-cycle dormait à l'aveugle même à froid.** Un device Nominal sans strain
   payait ×0.1 en Normal après chaque job, pour rien.

## 2. Ce qui ne change pas

- **`PacePolicy` reste LA décision** : ses portes (`ThermalSevereOrWorse`,
  `ThermalModerateOrWorse`, `ThermalLightOrWorse`, `ThermalHeadroomLow`) disent « attends ».
- **`DutyCyclePauseCalculator` reste l'arithmétique du duty cycle** (Gentle ×1.0,
  Normal ×0.1, cap 30 s) : il reçoit l'état, il ne lit jamais le « trop chaud ».
- Batterie basse, chargeur, `Now`/`Live`/`OnCharge`, les `WaitReason` : inchangés. Le
  module natif `device-status` : inchangé (headroom mesuré, `isHeadroomMeasured`,
  événement de niveau).

## 3. Le volet thermique en 4 points

### 3.1 Transporter le fait « mesuré » — `DeviceState`

`DeviceState.isThermalHeadroomMeasured`, alimenté par `SystemDeviceStateReader` depuis le
module : `true` sur Android API 31+ (mesuré), `false` sur l'estimé par paliers (iOS, ou
estimateur Android répondeur NaN).

### 3.2 Recalibrer la tension — `DeviceStrainMonitor`

- La règle headroom ne s'applique **qu'à un headroom mesuré**.
- **Hystérésis** : engagée à `> 0.70`, relâchée à `<= 0.60` ; la bande tient l'état
  précédent.
- **Garde-fou** : un état non mesuré **réinitialise le latch**.
- Les deux seuils restent à calibrer par la passe device (l'API
  `getThermalHeadroomThresholds()`, API 35+, lira les seuils propres au device ;
  follow-up).

### 3.3 Refroidir par sonde courte — `CoolingDelayEstimator`

- Une attente sur `ResumeCondition.DeviceCooled` dort **la sonde apprise**
  (`getRetryDelayMs()`), plus jamais une constante : au réveil, le worker re-demande,
  `Throttle.askToRun()` **relit le `DeviceState`** (0 % CPU, rate-limité 1 Hz côté natif).
- `INITIAL_DELAY_MS = 8_000`, `MIN_DELAY_MS = 8_000`, `MAX_DELAY_MS = 60_000` (le plafond
  bas garde une sonde, pas un somme), `GROWTH_FACTOR = 1.5`, `SHRINK_FACTOR = 0.75`.
  Séquence : 8 → 12 → 18 → 27 → 40.5 → 60 (cap).
- **Le feedback est binaire et consommé une fois** par la machine à états (§ 5) : une
  décision qui attend encore sur `DeviceCooled` → `registerStillStrained()` ; tout le reste
  (une autre condition, un refus, un accord) → `registerCooled()`.
- L'overlay affiche le délai appris via l'`ActivityWait.totalMs` existant. Le follow-up
  `whenCooled()` est réalisé (§ 4) : l'événement natif de niveau réveille l'attente dès que
  le device descend d'un cran, la sonde apprise reste le fallback.

### 3.4 Ne rien devoir à froid — `DutyCyclePauseCalculator`

- En **Normal**, la pause tombe à **0 ms sur un device froid**, sinon ×0.1 ; Gentle garde
  ×1.0 ; Full/Paused → 0.
- Règle exacte du froid :
  `thermalStatus === Nominal && !isPowerSaverActive && (!isThermalHeadroomMeasured ||
  thermalHeadroom <= HEADROOM_RELEASE_THRESHOLD)`.
  La jambe headroom ne lie qu'une valeur **mesurée** : un iOS froid en Nominal bénéficie
  du 0 ms comme un Android mesuré froid. Un état **inconnu** (`null`) ne gagne jamais le
  zéro : la pause pleine du pace s'applique.

## 4. Les conditions de reprise — `ResumeCondition`

Une attente porte une `reason` (journal, `WaitReason`) et une **condition de reprise**
(`resumeWhen: ResumeCondition | null`) — ce qui la lève. `PowerSaverActive` n'attend plus
sur le refroidissement : refroidir un téléphone déjà `Nominal` ne coupe jamais
l'économiseur.

| Condition | Résolution | Délai planifié |
|---|---|---|
| `ChargerConnected` | événement batterie (`whenCharging()`) | null |
| `DeviceCooled` | l'événement natif de niveau (`whenCooled()`), la sonde apprise en fallback (`CoolingDelayEstimator`) | 8 s → 60 s (la sonde) |
| `PowerSaverDisabled`, `RecordingEnded` | re-vérification (changement d'état) | 30 s |
| reliquat de pause (`CooldownPause`) | horloge | le reliquat de l'échéance |
| mémoire / modèle indisponible | horloge | 5 s |

Le `whenCooled()` (ThermalDropAwaiter) souscrit à l'événement natif
`onThermalStatusLevelChanged` : l'attente se lève à la **première baisse stricte de niveau**
sous le statut lu à la demande, et une re-lecture juste après l'abonnement rattrape une
baisse arrivée dans l'intervalle (le natif n'émet que sur changement). Exception : sur
`Nominal`, aucune baisse de niveau ne peut jamais venir (la tension vient du headroom seul,
Android API 31+) — l'attente reste sonde-pure, sans souscription. La course événement/sonde
nourrit le log `[Throttle] cooling probe` (`wokenBy: thermal-event | probe-timeout`) et le
désabonnement est systématique (résolution, abort, erreur).

Conséquences : en enregistrement à froid (`Nominal` + `Recording` + Gentle activé +
`PowerSaverActive`), le job attend 30 s au lieu de spin-loop la sonde à 8 s pendant toute
la consultation ; en `Light` + `PowerSaverActive` hors recording, la condition reste
`PowerSaverDisabled` et le feedback de l'estimateur n'est pas faussé.

## 5. La machine à états — `ThrottleState`

`ThrottleState` remplace quatre primitifs mutables (`pendingPauseMs`, `paceOfLastJob`,
`lastGrantedState`, `coolingWaitPlanned`). Immuable : chaque transition répond un
**nouvel** état et refuse une transition impossible par une `PipelineException`
(fail-fast) — une situation invalide n'est pas représentable.

| Phase | Sens | Champs |
|---|---|---|
| `Idle` | rien en vol | `cooldownUntilMs` (échéance monotone, 0 = rien à payer) |
| `Preparing` | un job en cours d'admission : `JobResourcePreparer` prépare ses modèles | — |
| `Running` | un job accordé s'exécute | `runningPace` |
| `Cooling` | une attente `DeviceCooled` a armé la sonde ; le prochain `askToRun()` la consomme | `cooldownUntilMs` conservé |

```mermaid
stateDiagram-v2
    [*] --> Idle
    Idle --> Preparing: withPreparationStarted
    Preparing --> Running: withJobRunning (préparation accordée)
    Preparing --> Idle: withPreparationAbandoned (attente mémoire / échec)
    Running --> Idle: withJobFinished (échéance = now + pause)
    Idle --> Cooling: withCoolingProbeArmed (décision DeviceCooled)
    Cooling --> Idle: withCoolingProbeConsumed (feedback une fois)
    Running --> Idle: withPassEnded (échéance conservée)
    Preparing --> Idle: withPassEnded (échéance conservée)
    Cooling --> Idle: withPassEnded (échéance conservée)
```

- **Exclusivité stricte** : `Running` n'est atteint qu'après une préparation **accordée** ;
  un second `askToRun()` pendant `Preparing` ou `Running` lève l'invariant. Un
  `reportFinishedJob()` sans job en vol aussi.
- **Échéance monotone** : posée à `nowMs + pauseMs` en fin de job. Au `askToRun()`
  suivant (hors `ExecutionMode.Now`), le reliquat vaut `max(0, cooldownUntilMs - now)`.
  File vide ou attente plus longue : le temps qui passe éteint la dette ; une sonde plus
  courte que la pause laisse le reliquat à payer.
- **Lecture post-job fraîche** : `reportFinishedJob()` relit le `DeviceState` **après**
  l'effort du job pour calculer la pause — un job démarré à froid finit souvent tiède.
- **`ExecutionMode.Now`** ne paie jamais le reliquat.
- **`releaseModels()`** (fin de passe, stop, worker interrompu) : `withPassEnded()`
  ramène n'importe quelle phase à `Idle`, libère la réservation d'un modèle resté
  verrouillé, rend la RAM — et **conserve `cooldownUntilMs`** : un job qui arrive 2 s
  après la fin de passe doit encore la dette du précédent.

## 6. Les défauts de cycle de vie corrigés

| # | Défaut | Correctif |
|---|---|---|
| 1 | Machine à états implicite par 4 primitifs mutables | `ThrottleState` immuable, transitions typées, fail-fast |
| 2 | Pause payée deux fois (file inactive) et cumulée après un `Cooling` | échéance monotone `cooldownUntilMs`, reliquat nul une fois le temps passé |
| 3 | État lu *avant* le job pour décider la pause *après* le job | relecture fraîche dans `reportFinishedJob()` |
| 4 | `Now` bloqué par la pause en attente | `Now` ignore le reliquat |
| 5 | Mutation avant `prepare()` (job fantôme), réservation posée trop tard, fuite de réservation | état `Preparing` + abandon propre ; réservation dès le `load()`, sonde de cible protégée ; `releaseModels()` libère d'abord la réservation |
| 6 | `PowerSaverActive` sur `DeviceCooled` (spin-loop 8 s à froid, feedback faussé) | condition dédiée `PowerSaverDisabled` (§ 4) |
| 7 | Attentes décrites deux fois (timer vs overlay), `MEMORY_RETRY_DELAY_MS` câblé à deux endroits | un seul `WaitPlan` par attente |
| 8 | **Deadlock batterie 20–50 %** : sous 0,50, un `Gentle` (Light, headroom engagé ou power saver) était dégradé en attente du chargeur, sans timer — le pipeline ne repartait jamais, même refroidi | seul `< 0.20` impose `ChargerConnected` ; dans la bande 20–50 %, la batterie **plafonne à Gentle** et n'attend jamais : un `Gentle` accordé le reste, une attente thermique ou power saver garde sa propre condition |
| 9 | `releaseModels()` remettait l'échéance à zéro | `withPassEnded()` conserve `cooldownUntilMs` |
| 10 | Un `await deviceStateReader.read()` natif imprévue pouvait laisser le job en `Running` et sauter la libération | lecture protégée : état illisible → pause pleine (jamais le zéro à froid), transition hors de `Running` dans un `finally` |

## 7. Un seul plan d'attente — `WaitPlan`

Chaque attente est décrite **une fois** : `WaitPlan { reason, resumeWhen, plannedMs, until }`.
`forDelay()` endort l'horloge, `forEvent()` résout sur un événement (le chargeur) sans
délai planifié, le constructeur (événement ou délai) course l'événement natif (`whenCooled()`) contre le
délai de sonde — le `plannedMs` nourrit toujours l'overlay, quel que soit le réveil.
`JobAdmission.waiting(plan)` et `ActivityWait.ofPlan(plan, now)` (l'overlay)
derivent du même objet — l'affichage et le vrai timer ne peuvent plus diverger. Le délai de
reprise mémoire (`JobResourcePreparer.MEMORY_RETRY_DELAY_MS`) n'est plus reconstruit par la
façade.

## 8. Terminologie du dossier

| Classe | Nature | Rôle |
|---|---|---|
| `Throttle` | acteur | le guichet : admet, attend, conduit la machine à états |
| `PacePolicy` | acteur | la table de décision état du phone → pace |
| `DeviceStrainMonitor` | acteur | observe la tension (headroom mesuré, power saver), hystérésis |
| `DutyCyclePauseCalculator` | acteur | l'arithmétique de la pause duty-cycle |
| `CoolingDelayEstimator` | acteur | apprend la durée de la prochaine sonde |
| `JobResourcePreparer` | acteur | prépare modèles + cible d'exécution d'un job admis |
| `ThrottleState` | donnée + transitions | la machine à états immuable |
| `JobAdmission` | donnée | la décision sur une demande de job (`granted`/`waiting`/`refused`) |
| `PaceDecision`, `Pace`, `PaceSettings` | donnée | la décision de pace et ses paramètres |
| `ResumeCondition` | donnée (enum) | ce qui lève une attente |
| `CoolingWakeSource` | donnée (enum) | ce qui a terminé la dernière sonde (événement ou timeout) |
| `WaitPlan` | donnée | une attente décrite une fois |
| `StepRequirements` | donnée | ce qu'un step exige du device |
| `JobResult` | donnée | durée et succès d'un job exécuté |
| `ComputeTarget` | donnée | où le job s'exécute |
| `ThermalDropAwaiter` | acteur (DeviceState) | l'attente du drop de niveau natif : baisse stricte, re-lecture de rattrapage, désabonnement systématique |

## 9. Tests

- `ThrottleState.test.ts` : transitions valides, invariants, reliquat de l'échéance, sonde
  armée et consommée une fois, fin de passe depuis toute phase avec l'échéance conservée,
  immutabilité.
- `Throttle.test.ts` : les cas de non-régression (cooling couvrant la pause, sonde plus
  courte que la pause, file inactive, fin de passe conservant la dette, pause sur l'état
  post-job dans les deux sens, `Now` et l'échéance, préparation en attente ou en échec sans
  job fantôme, état post-job illisible, `releaseModels()` libérant une réservation, batterie
  45 % repartant par la sonde sans chargeur), les invariants fail-fast, le power saver sur
  sa propre condition, le réveil anticipé par l'événement thermique (sonde 40,5 s réveillée
  à 12 s, dette de pause conservée, désabonnement une fois la course finie, `Nominal` sans
  souscription) et le `wokenBy` du log de sonde.
- `ThermalDropAwaiter.test.ts` : résolution sur baisse stricte, réchauffement ignoré,
  lecture de rattrapage (baisse arrivée avant l'abonnement), désabonnement sur abort
  (y compris une souscription réglée après l'abort), listener natif indisponible, niveau
  natif inconnu.
- `PacePolicy.test.ts` : la bande 20–50 % plafonne à Gentle et conserve les conditions
  d'attente thermique et power saver ; seul `< 20 %` attend le chargeur.
- `JobResourcePreparer.test.ts`, `DeviceStrainMonitor.test.ts`,
  `DutyCyclePauseCalculator.test.ts`, `PaceDecision.test.ts`, `ThrottleFrontier.test.ts`.

## 10. Validation device — Pixel 10a, résultats du 04/12

Extension de `docs/protocole-calibration-seuils-pipeline.md`, sur Pixel 10a (radio au
repos, câble données). Passe du 04/12 sur le lot Throttle (`208db4a`), chiffres mesurés :

1. **Calibration des seuils — clos.** Repos (~31 °C peau) : `thermalHeadroom ≈ 0.53`
   mesuré, thermal status 0. Seuils du device (`dumpsys thermalservice`, API 35) :
   **LIGHT 0.80 / MODERATE 0.93 / SEVERE 1.00** — l'ancien seuil 0.35 classait le repos
   en strainé (§ 1). `0.70/0.60` validés : le repos tient Nominal avec 0.17 de marge sous
   le LIGHT constructeur, et l'hystérésis n'engage qu'au-delà de ce que l'OS appelle Light.
2. **Référence de refroidissement — couvert indirectement.** Pas de run Severe délibéré :
   en charge ASR le headroom franchit 0.70 (gentle + sonde) puis repasse ≤ 0.60 en ≤ 8 s.
   Le relevé Severe → Light → Nominal nu/coque reste un bonus optionnel.
3. **Convergence de la sonde — clos.** Bench complet du 04/12 : 2 sondes sur tout le run,
   `sleptDelayMs = 8000, isStillStrained = false` à chaque fois — l'estimateur reste au
   plancher 8 s (0 ratée, loin du critère « ±25 % en ≤ 3 ratées »).
4. **Gain de cadence — clos.** Two-Voice `podcast_16k` (10 min, x10) : 61 segments ASR,
   ~17,5 min mur-à-mur capture incluse → **~35–40 s/segment net** contre 3,7 min/segment
   avant le lot (×5-6). Sous gentle, chaque job paie une `cooldown-pause` de 13–25 s (cap
   30 s). `speaker-attribution` : 58 573 ms, réussi du premier coup. Android a coupé la
   charge USB en fin d'ASR (protection thermique, peau 39–43 °C) : le throttle a enchaîné
   en gentle sur batterie (93 %), sans blocage ni dégradation.
5. **Batterie 20–50 % — ouvert.** Un pass sur device tiède et débranché doit reprendre au
   refroidissement, sans jamais exiger le chargeur.
