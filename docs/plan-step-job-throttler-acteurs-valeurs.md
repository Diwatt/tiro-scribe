# Plan — `StepJobThrottler` : acteurs sans état, mémoire en valeurs

Statut : plan validé par F. (2026-12-19), écarts du § 7 compris, à appliquer dans le dossier
`src/Pipeline/Throttle/` (la façade reste `StepJobThrottler`). Refactor **sans changement de
comportement** : chaque étape passe la suite existante avant la suivante. Les seuls écarts sont
listés au § 7 et ne touchent que des chemins d'erreur de programmation.

## 1. Diagnostic

La grille « Rôles et noms » d'`AGENTS.md` dit : un acteur est sans état. Dans le dossier, 10 classes
présentées comme des acteurs gardent une mémoire modifiable cachée. On ne peut donc pas comprendre
une classe sans l'ouvrir : son nom annonce une action, mais son résultat dépend d'un champ mis à
jour ailleurs, à un autre moment.

| Classe | Mémoire cachée | Effet |
|---|---|---|
| `Strain/DeviceStrainMonitor` | `isHeadroomEngaged` | `PacePolicy` paraît pur mais ne l'est pas |
| `Pace/DutyCyclePauseCalculator` | `lastFactor`, écrit pendant un `get…` | lu après coup par `StepJobCloser` et `EncounterFinalizer` |
| `CoolingDelayEstimator` | `delayMs` | appris dans `WaitPlanner`, piloté par le throttler |
| `WaitPlanner` | `coolingWokenBy`, `cooledWaitPending` | lu puis effacé en deux appels par `StepJobCloser` |
| `RegimeChangeNotifier` | `lastGrantedRegime` (objet littéral) | — |
| `StepJobCloser` | compteurs thermiques | prend **et rend** l'état du throttler |
| `DutyCycleLearning/AdaptiveDutyCycleController` | série, hold-off, identité, `new` de 3 sous-objets | identité en double avec le repository, qui la tamponne déjà à l'enregistrement |
| `DutyCycleLearning/PauseBucketPair` | 8 compteurs | — |
| `DutyCycleLearning/LongSegmentBaseline` | référence, fenêtre, compteur | — |
| `DutyCycleLearning/BrakeReasonDetector` | `lastThermalStatus`, écrit dans `getBrakeReasonOf` | — |

Autres doublons :
- Le fait « une attente de refroidissement a eu lieu » est stocké deux fois : la phase `Cooling`
  et `cooledWaitPending`.
- Des attentes sont construites à 3 endroits : `WaitPlanner`, le throttler (cooldown) et le
  préparateur (manque de RAM).
- Un job terminé est décrit par 3 valeurs : `StepJobResult`, `FinishedStepJob`,
  `FinishedStepJobReading`. Dans `StepJobResult`, `audioDurationMs` et `transcribeMs` sont des
  copies de `segmentTiming`.

## 2. Principe cible

> **Une seule classe a de la mémoire : `StepJobThrottler`. Il la tient sous forme de valeurs
> nommées. Tout le reste est un acteur sans état, ou `PassAccumulator`, l'objet de travail de la passe.**

On lit les champs du throttler pour savoir ce qu'il sait, et ses 3 méthodes publiques pour savoir
ce qu'il fait. Chaque acteur se teste en une ligne, entrée → sortie, sans préparation.

Vocabulaire (un mot = un sens) :
- **Cooldown** remplace « pause » et « duty-cycle » partout.
- **Postponement** : le job est reporté. C'est la réponse d'attente au worker : pourquoi, jusqu'à
  quelle condition, combien de temps, et la promesse `elapsed`. Son `verdict` reste
  `Verdict.Waiting`, et `WaitingPace` garde son nom (côté rythme, le glossaire « Waiting » s'applique).
- **Permission** : la réponse à « puis-je exécuter ce job ? », soit `Grant`, soit `Postponement`,
  soit `Refusal`.
- **Cooling recheck** remplace « cooling probe ».

**Le dossier fait contexte.** Une classe ne répète pas le nom de son dossier : le chemin le dit
déjà, comme pour `Installation/Installer` et `Installation/Downloader` (`plan-nommage-inference-pipeline.md` § 1.4).
Le dossier s'appelle `Throttle` : le chemin fait contexte. La façade `StepJobThrottler` porte le
préfixe `StepJob` partagé avec ce qui vit hors du dossier (`FinishedStepJob`, `StepJobRunner`,
`StepJobTiming`).
À l'intérieur, on ne le répète pas : `Grant`, `Postponement/Scheduler`, `Cooldown/Calculator`.

Trois exceptions, chacune avec sa raison :
- **`GrantedPace` / `WaitingPace` / `RefusedPace` / `PaceDecision`** gardent `Pace`. Un adjectif
  seul (`Granted`) ne nomme rien, et cette union est l'exemple canonique d'`AGENTS.md`.
- **`Cooldown/Value/Observation`**, et non `Sample` : dans l'app, *sample* veut dire échantillon
  PCM (`nbSamples`, `SAMPLES_PER_MS`).
- **`Cooldown/Value/LearnedCalibration`**, et non `Profile` : *Profile* est réservé au profil de
  traitement. Le nom fait écho à l'entité persistée `AdaptiveDutyCycleCalibration`.

Aucun des noms courts n'entre en collision dans le barrel `@/Pipeline` (vérifié le 2026-12-19).

## 3. Arborescence cible

```
src/Pipeline/Throttle/
├── README.md                      acteurs dans l'ordre d'appel, objet de travail, valeurs
├── StepJobThrottler.ts            la façade, seule classe avec de la mémoire
├── Telemetry.ts                   acteur : logs + journal de tuning (absorbe RegimeChangeNotifier)
├── Value/                         le contrat avec le worker et les steps
│   ├── Permission.ts              union Grant | Postponement | Refusal (ex-StepJobAdmission)
│   ├── Grant.ts                   ex-GrantedAdmission
│   ├── Refusal.ts                 ex-RefusedAdmission
│   ├── RefusedReason.ts           sorti de StepJobAdmission.ts
│   ├── Verdict.ts  StepRequirements.ts  ComputeTarget.ts      inchangés
│   ├── JobSlot.ts                 ex-StepJobThrottlerState sans la phase Cooling
│   └── PassReport.ts              ce que lit EncounterFinalizer
├── Pace/                          à quel rythme le téléphone peut travailler
│   ├── Policy.ts                  acteur (ex-PacePolicy)
│   ├── StrainSlowdown.ts          acteur (ex-Strain/DeviceStrainMonitor)
│   └── Value/
│       ├── Pace.ts  PaceDecision.ts  GrantedPace.ts  WaitingPace.ts  RefusedPace.ts
│       ├── Settings.ts            ex-PaceSettings
│       ├── Ruling.ts              sortie de Policy : décision + verrou
│       ├── StrainLatch.ts
│       └── GrantedThermalPace.ts
├── Postponement/                  quand le worker peut redemander
│   ├── Scheduler.ts               acteur (ex-WaitPlanner)
│   └── Value/
│       ├── Postponement.ts        ex-WaitPlan + ex-WaitingAdmission, fusionnés
│       ├── WaitReason.ts          sorti de StepJobAdmission.ts
│       ├── WaitTrigger.ts         ex-CoolingWakeSource (Delay / Event)
│       ├── ResumeCondition.ts     inchangé
│       └── CoolingRecheck.ts      absorbe CoolingDelayEstimator + les drapeaux de WaitPlanner
├── Resource/                      ce qu'un job accordé reçoit
│   ├── Reserver.ts                acteur (ex-StepJobResourcePreparer)
│   └── Value/
│       ├── ReservationAttempt.ts  union Reservation | Shortage
│       ├── Reservation.ts         cible de calcul + modèles réservés
│       └── Shortage.ts            raison du manque (mémoire, modèle indisponible)
└── Cooldown/                      le repos dû après un job, et son apprentissage
    ├── Calculator.ts              acteur (ex-Pace/DutyCyclePauseCalculator)
    ├── RatioAdjuster.ts                acteur AIMD (ex-AdaptiveDutyCycleController)
    ├── BrakeDetector.ts           acteur (ex-BrakeReasonDetector)
    ├── PassAccumulator.ts               objet de travail : compteurs de la passe
    └── Value/
        ├── Cooldown.ts            facteur + durée d'un repos
        ├── Debt.ts                le repos encore dû
        ├── LearnedCalibration.ts  ratios appris + sessions + référence (absorbe PauseBucketPair)
        ├── RtfBaseline.ts         référence RTF à froid (ex-LongSegmentBaseline, partie persistée)
        ├── LearnedRatio.ts        ex-LearnedPauseBucket
        ├── RatioChange.ts         ex-AdaptivePauseAdjustment
        ├── RatioChangeReason.ts   ex-AdaptiveAdjustmentReason
        ├── Adjustment.ts          sortie de RatioAdjuster : calibration + changement
        └── Observation.ts         ex-FinishedStepJobReading
```

Noms de champs dans la façade : le champ garde le contexte que le chemin d'import donnait
(`pacePolicy: Policy`, `postponementScheduler: Scheduler`, `resourceReserver: Reserver`,
`cooldownCalculator: Calculator`, `cooldownRatioAdjuster: RatioAdjuster`, `cooldownDebt: Debt`).

Supprimés à la fin : `StepJobCloser`, `RegimeChangeNotifier`, `CoolingDelayEstimator`, `WaitPlanner`,
les dossiers `DutyCycleLearning/` et `Strain/`, `Pace/DutyCyclePauseCalculator`, `Value/StepJobResult`,
`Value/FinishedStepJobReading`, `Value/StepJobThrottlerState`, `Value/WaitPlan`,
`Value/StepJobAdmission`, `Value/*Admission`, `Value/CoolingWakeSource`, `Value/LearnedPauseBucket`,
`Value/AdaptivePauseAdjustment`, `Value/AdaptiveAdjustmentReason`.

`Orchestration/Value/FinishedStepJob` devient la valeur unique du job terminé : il gagne
`timing: StepJobTiming | null`, et `audioDurationMs` / `transcribeMs` se lisent dans `timing`.

## 4. La façade cible

Champs (la seule mémoire du dossier) :

| Champ | Type | Survit à `endPass` |
|---|---|---|
| `jobSlot` | `JobSlot` | remis à `Free` |
| `cooldownDebt` | `Debt` | oui |
| `strainLatch` | `StrainLatch` | oui |
| `coolingRecheck` | `CoolingRecheck` | désarmé ; le délai et `hasWaitedSinceLastJob` survivent |
| `grantedThermalPace` | `GrantedThermalPace \| null` | oui |
| `lastCooldown` | `Cooldown` (facteur initial `NORMAL_FACTOR`, durée 0) | oui |
| `learnedCalibration` | `LearnedCalibration` | replié (EMA) |
| `passAccumulator` | `PassAccumulator` | remplacé par `Container.factory(PassAccumulator)()` |

Dépendances : `SystemDeviceStateReader`, `Pace/Policy`, `Postponement/Scheduler`, `Resource/Reserver`,
`Cooldown/Calculator`, `Cooldown/RatioAdjuster`, `AdaptiveDutyCycleCalibrationRepository`,
`Telemetry`, `Clock`, `PipelineActivity` (sans valeur par défaut), `() => PassAccumulator`.

Méthodes publiques :

```ts
askPermission(requirements: StepRequirements, mode: ExecutionMode): Promise<Permission>
reportFinished(finishedStepJob: FinishedStepJob): Promise<void>
endPass(): Promise<void>
unloadCapabilitiesForStaleSession(capabilities: readonly string[]): Promise<void>
restoreCalibration(calibration: AdaptiveDutyCycleCalibration | null): void
resetLearning(): void
getPassReport(): PassReport
getCalibrationSnapshot(): AdaptiveDutyCycleCalibration
```

Déroulé de `askPermission` (l'ordre actuel est conservé) :
1. `jobSlot.assertFree()` (écart § 7.1).
2. `deviceState = deviceStateReader.read()` ; `activity.setLastDeviceState(deviceState)`.
3. `ruling = pacePolicy.decide(deviceState, mode, strainLatch)` ; `strainLatch = ruling.strainLatch`.
4. `announceThermalPaceChange(ruling.decision, deviceState)` : si accordé et différent de
   `grantedThermalPace`, alors `telemetry.logThermalPaceChange(...)` et mise à jour du champ.
5. Si `coolingRecheck.isArmed` : `next = coolingRecheck.withOutcome(ruling.decision)`,
   puis `telemetry.logCoolingRecheck(coolingRecheck, next, ruling.decision)`, puis
   `coolingRecheck = next`.
6. `remainingCooldownMs` = 0 si `ruling.isCooldownWaived`, sinon
   `cooldownDebt.getRemainingMs(now)`. `Policy` pose `isCooldownWaived` à vrai sur tout `Ruling`
   du mode `Now` (accordé, en attente ou refusé) : la valeur loguée reste donc 0 en mode `Now`
   et `getRemainingMs(now)` sinon, comme aujourd'hui. La façade ne lit plus `ExecutionMode`.
7. `permission = decidePermission(...)` :
   - refus → `Refusal` ;
   - attente → `postpone(postponementScheduler.scheduleFor(waitingPace, deviceState, coolingRecheck.delayMs))`,
     et si `resumeWhen === DeviceCooled`, `coolingRecheck = coolingRecheck.withArmed()` ;
   - dette restante → `postpone(postponementScheduler.scheduleCooldown(remainingCooldownMs))` ;
   - sinon `reserveGranted(...)`.
8. `telemetry.logPermission(permission, deviceState, ruling.decision, remainingCooldownMs)`.

`reserveGranted` : `jobSlot.withReserving()` → `resourceReserver.reserve(requirements, deviceState)`. Selon
le résultat :
- exception → `withFree()` puis on relance ;
- `Shortage` → `withFree()`, puis `telemetry.logMemoryWait(deviceState)` si la raison est
  `MemoryInsufficient`, puis `postpone(postponementScheduler.scheduleResourceRetry(reason))` ;
- sinon → `withRunning(pace)`, `activity.setPace(pace)`, `new Grant(target, models)`.

`postpone(postponement)` : `activity.setWait(ActivityWait.ofPostponement(postponement, now))`,
puis renvoie le `postponement` lui-même : la réponse au worker et la vue de l'overlay viennent de
la même valeur. Pour une attente de refroidissement, on écrit le déclencheur résolu dans
`coolingRecheck.withTrigger(trigger)`. C'est le seul `then` de la façade, sur la promesse `elapsed`.

Déroulé de `reportFinished` (ordre actuel conservé) :
1. `pace = jobSlot.getRunningPace()` ; `activity.setLastJob(finishedStepJob)` ;
   `resourceReserver.release()`.
2. `deviceStateAfter = readDeviceStateAfterJob()`. Un échec appelle
   `telemetry.logPostJobReadFailure` et renvoie `DeviceState.unknown()`.
3. `lastCooldown = cooldownCalculator.compute(pace, finishedStepJob.durationMs, deviceStateAfter,
   learnedCalibration.getRatioFor(deviceStateAfter.isCharging))`.
4. `jobSlot = jobSlot.withFree()` ; `cooldownDebt = Debt.until(now + lastCooldown.durationMs)`.
5. `passAccumulator.countThermalStatus(deviceStateAfter.thermalStatus)`.
6. `observation = new Observation(finishedStepJob, deviceStateAfter, coolingRecheck.hasWaitedSinceLastJob)` ;
   `coolingRecheck = coolingRecheck.withJobFinished()`.
7. `adjustment = cooldownRatioAdjuster.adjust(observation, passAccumulator, learnedCalibration)` ; `learnedCalibration = adjustment.learnedCalibration`.
8. `telemetry.logFinished(finishedStepJob, pace, deviceStateAfter, lastCooldown, adjustment, passAccumulator)` :
   événement `AsrSegment`, événement `ThrottleAdjust` si `change !== null`, puis le debug
   « finished step job closed ».

Déroulé de `endPass` (ordre actuel conservé) :
1. `jobSlot = jobSlot.withFree()` ; `coolingRecheck = coolingRecheck.withDisarmed()`.
2. `resourceReserver.release()` ; `await resourceReserver.releaseModels()`.
3. `learnedCalibration = learnedCalibration.withFoldedPass(passAccumulator, now)` ; `passAccumulator = createPassAccumulator()`.
4. `calibrationRepository.saveCalibration(getCalibrationSnapshot())`. Un échec appelle
   `telemetry.logCalibrationSaveFailure` sans relancer.

## 5. Contrats des nouvelles classes

### Valeurs (toutes `public readonly`, withers, aucun état modifiable)

- **`JobSlot`** (`phase: JobSlotPhase { Free, Reserving, Running }`, `runningPace: Pace | null`).
  Méthodes : `free()` (static), `assertFree()`, `getRunningPace()`, `withReserving()`,
  `withRunning(pace)`, `withFree()`. Les deux premières transitions vérifient la phase et lèvent
  `PipelineException` ; `withFree()` part de n'importe quelle phase. Reprend les messages actuels.
- **`Debt`** (`untilMs`). Méthodes : `none()`, `until(ms)`, `getRemainingMs(nowMs)`.
- **`StrainLatch`** (`isEngaged`). Méthodes : `released()`, `withReading(deviceState)`, qui reprend
  à l'identique `updateHeadroomEngagement` (hystérésis, `HEADROOM_DOWNGRADE` / `HEADROOM_RELEASE`,
  et un headroom non mesuré qui relâche le verrou).
- **`CoolingRecheck`** (`isArmed`, `delayMs`, `hasWaitedSinceLastJob`, `lastTrigger: WaitTrigger | null`).
  Constantes reprises de `CoolingDelayEstimator` (`INITIAL/MIN/MAX_DELAY_MS`, `INCREASE/DECREASE_FACTOR`).
  Méthodes :
  - `initial()` ;
  - `withArmed()` : armé, `hasWaitedSinceLastJob = true`, `lastTrigger = null` ;
  - `withOutcome(decision)` : désarme, puis multiplie le délai par 1,5 (plafond 20 000) si la
    décision attend toujours `DeviceCooled`, sinon par 0,5 (plancher 8 000), arrondi ;
  - `withTrigger(t)`, `withJobFinished()` (remet `hasWaitedSinceLastJob` à faux), `withDisarmed()` ;
  - `isStillStrained(decision)` (static, réutilisé par le log).
- **`GrantedThermalPace`** (`thermalStatus`, `pace`). Méthode : `equals(other)`.
- **`Cooldown`** (`factor`, `durationMs`).
- **`LearnedCalibration`** (`chargingRatio`, `batteryRatio`, `persistedCharging: LearnedRatio`,
  `persistedBattery: LearnedRatio`, `baseline: RtfBaseline`, `updatedAtMs: number | null`).
  Constantes reprises de `PauseBucketPair` (`MAX_RATIO = 0.5`, `NEUTRAL_RATIO = 0.1`,
  `EMA_ALPHA = 0.3`). Méthodes :
  - `neutral()` ;
  - `fromCalibration(calibration | null)` : arrondi et bornes, sessions ≥ 0 entières, référence
    gelée si non nulle ;
  - `getRatioFor(isCharging)`, `withRatioFor(isCharging, ratio)` (arrondi au millième) ;
  - `withBaseline(baseline)` ;
  - `withFoldedPass(passAccumulator, nowMs)` : EMA seulement sur l'alimentation où la passe a vu des
    jobs, une première session adopte le ratio tel quel, sessions + 1 ;
  - `withLearningReset()` : ratios neutres, sessions à 0, référence vide, `updatedAtMs` conservé ;
  - `toCalibration(modelId, platform)` : `updatedAt` vaut `dayjs.utc(updatedAtMs)`, ou maintenant
    s'il est nul.
- **`RtfBaseline`** (`rtf: number | null`, `coldRtfs: readonly number[]`, `isFrozen`). Méthodes :
  `empty()`, `frozenAt(rtf | null)`, `withLongSegment(rtf, thermalStatus)` (ajoute un échantillon
  froid à `Nominal` tant que la référence n'est pas gelée, médiane, gel à 6), `hasDrifted(recentRtfs,
  nbLongSegmentsSeen)` (gelée, au moins 6 segments longs, médiane > référence × 1,25). Constantes
  reprises de `LongSegmentBaseline`.
- **`Observation`** (`finishedStepJob`, `deviceStateAfter`, `hasWaitedForCooling`).
- **`Adjustment`** (`learnedCalibration`, `change: RatioChange | null`).
- **`Ruling`** (`decision: PaceDecision`, `strainLatch: StrainLatch`, `isCooldownWaived = false`).
- **`Permission`** = `Grant` | `Postponement` | `Refusal`, union sur `verdict`. Chaque variante
  porte `reason: WaitReason | RefusedReason | null` pour le log, ce qui remplace
  `StepJobThrottler.getLoggedReasonOf`.
  - **`Grant`** (`verdict = Granted`, `target: ComputeTarget`, `models: ReservedModels`, `reason = null`).
  - **`Postponement`** (`verdict = Waiting`, `reason: WaitReason`, `resumeWhen: ResumeCondition | null`,
    `delayMs: number | null`, `elapsed: Promise<WaitTrigger>`). Factories :
    `afterDelay(reason, resumeWhen, delayMs, clock)` et `onEvent(reason, resumeWhen, event)`.
    Elles remplacent à la fois `WaitPlan` et `WaitingAdmission`, qui ne faisait qu'envelopper le plan.
  - **`Refusal`** (`verdict = Refused`, `reason: RefusedReason`).
- **`ReservationAttempt`** = `Reservation(target, models)` | `Shortage(reason)`,
  union sur `verdict` (`Granted` / `Waiting`).
- **`PassReport`** (`nbStepJobsByThermalStatus`, `lastCooldownFactor`, `calibration`).
- **`Ruling`** gagne `isCooldownWaived = false` ; `Policy` le pose à vrai sur toute décision du
  mode `Now` (le drapeau quitte `GrantedPace`).

### Objet de travail

- **`PassAccumulator`**, enregistré par `Container.register(PassAccumulator, () => new PassAccumulator())`, créé par
  `Container.factory`. Champs : jobs vus par alimentation, `stableStreak`, `holdOffRemaining`,
  `lastThermalStatus`, `recentLongRtfs` (fenêtre de 3), `nbLongSegmentsSeen`,
  `nbJobsByThermalStatus`. Méthodes : `countJob(isCharging)`, `countThermalStatus(status)`,
  `addLongSegmentRtf(rtf)`, `getRecentLongRtf()`, `hasObservedJobs(isCharging)`,
  `getNbJobsByThermalStatus()`, `getLastThermalStatus()`/`setLastThermalStatus(status)`, et les
  méthodes d'intention du compteur AIMD utilisées par `RatioAdjuster` : `startHoldOff(nbJobs)`,
  `hasHoldOff()`, `consumeHoldOffJob()`, `countStableJob()`, `restartStableCount()`.

### Acteurs (sans état, injectés)

- **`Policy.decide(deviceState, mode, strainLatch): Ruling`**. Même table qu'aujourd'hui.
  Le verrou n'avance **que** quand la règle de contrainte est atteinte (invariant § 6.4).
- **`StrainSlowdown.apply(deviceState, pace, strainLatch): Ruling`** : met à jour le verrou,
  puis applique `slowDown` (Normal → Gentle, Gentle → attente avec la condition de la cause).
- **`Scheduler`**. Méthodes :
  - `scheduleFor(waitingPace, deviceState, coolingDelayMs)` : chargeur sur événement ;
    refroidissement en course entre `whenCooled` et le délai, ou délai seul à `Nominal`/`Unknown` ;
    les autres conditions à `STATE_CHANGE_RETRY_DELAY_MS = 30000` ;
  - `scheduleCooldown(remainingMs)` (`WaitReason.CooldownPause`) ;
  - `scheduleResourceRetry(reason)` (`RESOURCE_RETRY_DELAY_MS = 5000`, ex-`MEMORY_RETRY_DELAY_MS`).
- **`Reserver`**. Méthodes : `reserve(requirements, deviceState): Promise<ReservationAttempt>`,
  `release()`, `releaseModels()`, `unloadCapabilities(capabilities)`. Il ne dépend plus de `Clock`.
  `RESERVATION_OWNER` est inchangé.
- **`Calculator.compute(pace, durationMs, deviceState, learnedRatio): Cooldown`**. Il délègue
  à `computeFull(pace, durationMs)` quand l'état est `Unknown`. Facteurs, plafond 15 000 et arrondi
  identiques.
- **`BrakeDetector.detect(observation, passAccumulator, hasRtfDrifted): RatioChangeReason | null`**,
  puis met à jour `passAccumulator.lastThermalStatus` si le statut est ordonné.
- **`RatioAdjuster.adjust(observation, passAccumulator, learnedCalibration): Adjustment`**. Ordre :
  `countJob`, segment long (fenêtre de la passe, puis `learnedCalibration.baseline.withLongSegment`), dérive,
  frein, hold-off, promotion.
- **`Telemetry`**. Méthodes : `logPermission`, `logMemoryWait`, `logCoolingRecheck`,
  `logThermalPaceChange`, `logFinished`, `logPostJobReadFailure`, `logStaleCapabilityUnload`,
  `logStaleCapabilityUnloadFailure`, `logCalibrationSaveFailure`. Préfixes, champs et niveaux
  identiques aux logs actuels. Le contexte appareil commun est une méthode privée
  `getDeviceContext(deviceState)`.

## 6. Invariants à garder (la suite existante les couvre ; ne pas les réécrire)

1. Un seul job en vol. Une seconde demande pendant `Reserving`/`Running` lève `PipelineException`.
2. Le mode `Now` ne paie pas la dette de cooldown, et la valeur loguée est alors `remainingCooldownMs = 0`.
3. Le cooling recheck s'arme sur une attente `DeviceCooled`. Il est consommé une seule fois par la
   demande suivante, avant la décision d'admission, et il est désarmé (pas consommé) par `endPass`.
   `hasWaitedSinceLastJob` survit à `endPass`.
4. Le verrou d'hystérésis n'avance que sur les chemins qui atteignent la règle de contrainte : pas
   en mode `Now`, pas à `Severe` et au-delà, pas sur les sorties anticipées pendant un enregistrement.
5. La dette de cooldown survit à `endPass`.
6. L'état après le job est lu **après** la libération des réservations. Une lecture qui échoue
   donne le cooldown complet du pace, jamais zéro.
7. Le cooldown est calculé **avant** l'apprentissage, avec le ratio courant de l'alimentation
   relevée après le job.
8. `lastCooldown` n'est pas remis à zéro entre les passes. `EncounterFinalizer` le lit pendant le
   job (avant `reportFinished`) : il voit le facteur du job précédent.
9. Le changement de ratio est comparé avant la borne et l'arrondi (`toRatio === fromRatio`), comme
   aujourd'hui. Ne pas « corriger ».
10. Les échantillons froids de la référence survivent aux passes ; seuls `restoreCalibration` et
    `resetLearning` les vident.
11. `resetLearning` ne touche ni au cooling recheck, ni au verrou, ni à la dette.
12. Le préparateur libère la réservation si la sonde de cible de calcul échoue, puis relance.

## 7. Écarts assumés

1. `askPermission` lève dès l'entrée si le slot n'est pas libre. Aujourd'hui, une demande en double
   renvoie parfois un refus ou une attente au lieu de lever, selon la décision. Les deux cas sont
   des bugs du worker.
2. `getCalibrationSnapshot().modelId` / `platform` viennent toujours de l'identité du repository.
   Avant, une calibration chargée apportait la sienne, mais c'est le même appareil, et
   `saveCalibration` tamponnait déjà l'identité du repository.
3. `updatedAt` est daté par `Clock`, plus par `new Date()`.
4. `resetLearning` recrée le `PassAccumulator` : il remet aussi à zéro la répartition thermique de la
   passe (et la fenêtre longue, le plateau, le hold-off), que l'ancien contrôleur laissait
   intacte. Chemin de remise à zéro de banc uniquement.

## 8. Étapes

Chaque étape : code, puis tests (ajoutés, déplacés, ou mis à jour pour les noms), puis
`pnpm test -- tests/Pipeline tests/Architecture tests/DevConsole tests/State`, puis `pnpm run naming:check`.
Aucune étape ne commence avant que la précédente soit verte.

### Étape 1 — Valeurs de mémoire, sans brancher

Chaque fichier naît directement à son chemin final (§ 3), et les tests suivent la même
arborescence sous `tests/Pipeline/Throttle/`.
Créer `Value/JobSlot`, `Value/RefusedReason`, `Pace/Value/StrainLatch`, `Pace/Value/GrantedThermalPace`,
`Postponement/Value/CoolingRecheck`, `Postponement/Value/WaitTrigger`, `Postponement/Value/WaitReason`,
`Cooldown/Value/Cooldown` et `Cooldown/Value/Debt`, avec un test par wither et par branche.
`ThrottleState.test.ts` devient `Value/JobSlot.test.ts`, sans les cas `Cooling`. Il n'y a encore
aucun appelant. Les imports directs de `WaitReason` / `RefusedReason` passent sur les nouveaux
fichiers : `FailedStepRetrier`, `ActivityWait`, `PacePolicy`, `WaitPlanner`, le préparateur,
`index.ts` et `PipelineWorker.test.ts`. Ceux qui passent par le barrel `@/Pipeline`
(`DevOverlaySnapshot`, …) ne changent pas.

### Étape 2 — Brancher la mémoire dans la façade

- Le throttler remplace `state` par `jobSlot`, `cooldownDebt` et `coolingRecheck`.
- `Pace/PacePolicy` devient `Pace/Policy`, `Value/PaceSettings` devient `Pace/Value/Settings`,
  et les valeurs de rythme (`Pace`, `PaceDecision`, `GrantedPace`, `WaitingPace`, `RefusedPace`)
  passent dans `Pace/Value/`.
- `Strain/DeviceStrainMonitor` devient `Pace/StrainSlowdown`, et `Policy.decide` renvoie `Ruling`.
  `PacePolicy.test.ts` devient `Pace/Policy.test.ts` et `DeviceStrainMonitor.test.ts` devient
  `Pace/StrainSlowdown.test.ts`, avec les mêmes cas sur la nouvelle signature.
- `CoolingDelayEstimator` est supprimé (ses tests vont dans `CoolingRecheck.test.ts`).
- `WaitPlanner` perd ses deux champs, et `consumeCoolingProbe` est supprimé.
- `RegimeChangeNotifier` devient sans état : il reçoit `previous` et `current`. Il fusionnera dans
  la télémétrie à l'étape 6.

Critère : `StepJobThrottler.test.ts` vert sans modifier une seule assertion.

### Étape 3 — Décision, attentes, ressources

- `WaitPlan` et `WaitingAdmission` fusionnent en `Postponement` (`until` → `elapsed`,
  `plannedMs` → `delayMs`).
- `WaitPlanner` devient `Postponement/Scheduler` (+ `scheduleCooldown`, `scheduleResourceRetry`).
- `StepJobAdmission` devient `Permission`, `GrantedAdmission` devient `Grant` et
  `RefusedAdmission` devient `Refusal`.
- `StepJobResourcePreparer` devient `Resource/Reserver`, qui renvoie `ReservationAttempt`.
- `Ruling.isCooldownWaived`.
- `decideAdmission` → `askPermission`, `admit` → `reserveGranted`, `admitOrWaitFor` →
  `decidePermission`, `answerWaiting` → `postpone`.

Appelants : `StepJobRunner` (`permission`, `permission.elapsed`, `permission.reason/delayMs`
dans le log, sans changer le nom des champs logués `reason` / `plannedMs` ; ses méthodes privées
prennent `grant: Grant`, `postponement: Postponement`, `refusal: Refusal`), `ActivityWait.ofPlan`
→ `ofPostponement`, `index.ts`, `PipelineWorker.test.ts`, `PipelineLifecycle.test.ts`,
`PipelineActivity.test.ts`, `AdmissionAssertion.ts` (renommé `PermissionAssertion.ts`),
`StepJobResourcePreparer.test.ts` (renommé `Resource/Reserver.test.ts`, les attentes
deviennent des `Shortage`).

### Étape 4 — Job terminé et cooldown

- `Orchestration/Value/FinishedStepJob` gagne `timing`, et `StepJobResult` est supprimé.
  `StepJobRunner` construit `new FinishedStepJob(step.key, durationMs, succeeded, timing)`.
- `closeFinished(stepKey, result)` → `reportFinished(finishedStepJob)`.
- `DutyCyclePauseCalculator` devient `Cooldown/Calculator`, sans état, et renvoie
  `Cooldown`. `getLastFactor` est supprimé, et le throttler garde `lastCooldown`.
- `StepJobCloser` est vidé dans la façade (déroulé § 4) ; le compteur thermique passe
  provisoirement sur un champ de la façade.
- `getPassReport()` remplace les trois lectures d'`EncounterFinalizer`, qui ne dépend plus que du
  throttler. `PipelineWorker` perd les dépendances `StepJobCloser`, `DutyCyclePauseCalculator` et
  `AdaptiveDutyCycleController`.

### Étape 5 — Apprentissage

- `PassAccumulator` (objet de travail), `LearnedCalibration`, `RtfBaseline`, `LearnedRatio`,
  `Observation`, `Adjustment`, `RatioChange`, `RatioChangeReason`.
- `RatioAdjuster` et `BrakeDetector` deviennent sans état.
- `AdaptiveDutyCycleController`, `PauseBucketPair`, `LongSegmentBaseline`, `BrakeReasonDetector`
  et `FinishedStepJobReading` sont supprimés.
- `restoreCalibration`, `resetLearning` et `getCalibrationSnapshot` passent sur le throttler.

Appelants :
- `PipelineBootstrapper` : `stepJobThrottler.restoreCalibration(loadedCalibration)`, et les appels
  `setCalibrationModelId/Platform` sont supprimés.
- `TuningConsoleState` : `stepJobThrottler.getCalibrationSnapshot()` / `resetLearning()`.
- `ThrottleAdjustTuningEvent.create(change, deviceState, baselineRtf, recentRtf)`.
- Tests : `AdaptiveDutyCycleController.test.ts` est éclaté en `Cooldown/RatioAdjuster.test.ts`,
  `Cooldown/Value/LearnedCalibration.test.ts` et `Cooldown/Value/RtfBaseline.test.ts`, avec les
  mêmes cas. `DutyCyclePauseCalculator.test.ts` devient `Cooldown/Calculator.test.ts`.
  `PipelineBootstrapper.test.ts` et `TuningConsoleState.test.ts` sont mis à jour.

### Étape 6 — Télémétrie et rangement

- `Telemetry` absorbe `RegimeChangeNotifier` et tous les logs du throttler. Le throttler
  ne dépend plus d'`AppLogger`.
- La valeur par défaut `activity = new PipelineActivity()` est supprimée.
- Les dossiers vidés (`Strain/`, `DutyCycleLearning/`) sont supprimés, et l'arborescence est
  comparée au § 3.
- `README.md` du dossier, sur le modèle de `src/Pipeline/Collation/README.md`.
- `StepJobThrottlerFrontier.test.ts` : la liste blanche devient `StepJobThrottler`,
  `Value/StepRequirements`, `Value/Permission`, `Value/Grant`, `Value/Refusal`, `Value/Verdict`,
  `Value/ComputeTarget`, `Postponement/Value/Postponement`, `ModelLoading/Value/ReservedModels`.
  Les trois exceptions « télémétrie » disparaissent.
- `StepJobThrottler.test.ts` (1273 lignes) est éclaté : ce qui teste une règle d'un acteur va dans
  le test de cet acteur, et le fichier de la façade garde l'enchaînement (sections « state machine »,
  « now rules », « cooling recheck », « cadence logs »).
- `ThrottleTestHarness.ts` : `makeStepJobThrottlerParts` est simplifié (les acteurs n'ont plus d'état).
- `docs/app_design_architecture.md` et `docs/plan-compute-budget.md` : mettre à jour les noms.

## 9. Fin

- `rg "DutyCycle|WaitPlan|Admission|StepJobCloser|Preparer|CoolingProbe|lastFactor" src tests`
  ne renvoie plus que l'entité persistée `AdaptiveDutyCycleCalibration`, son repository et leurs
  tests, dont le nom est volontairement inchangé (un renommage de table demanderait une migration).
- `rg -P "^\s+private (?!readonly)\w+\s*[:=]" src/Pipeline/Throttle` ne renvoie que les
  champs de `StepJobThrottler.ts` et `Cooldown/PassAccumulator.ts`.
