# ComputeBudget — arbre de décision et frontière d'isolation

> **Note (10/12/2026, noms mis à jour le 19/12/2026)** : ce document garde l'historique de la conception et de ses
> renommages. L'implémentation actuelle s'appelle **`StepJobThrottler`** (`src/Pipeline/Throttle/` :
> `StepJobThrottler`, `Policy`, `StepRequirements`, `Reserver`, `Telemetry`, `ModelCache.freeExcept`).
> Pour l'état courant, lire `docs/COOLING.md`, `docs/V1_ROADMAP.md` § 2.4 et `src/Pipeline/Throttle/README.md`.

Statut : document de conception. Codé et testé : les sections 2 à 7 (règles de pace, signaux,
scheduler dosé — commits `2ac0569`, `573a3b8` ; module `device-status` avec les signaux
mémoire — `6488692` ; le guichet — `9090427` ; le worker et les étapes derrière le
contrat — `10e5cac`). Resynchronisé sur les noms finaux : une seule décision de pace
avec sa raison (`88af97f`), UnitProvisioner au lieu de l'abstract (`dd65a41`), horloge
unique (`4670d06`), renommages lisibles (`309b036`). Le test d'architecture de la
frontière est `tests/Architecture/ComputeBudgetFrontier.test.ts`. Les décisions
dhermiques elles-mêmes ne changent pas (plan pipeline § 4, décisions du 19/11).

Noms retenus (règle : on lit le nom, on sait ce que la classe fait) :

| Avant | Après |
|---|---|
| AdmissionGate | **ComputeBudget** : décide si le téléphone peut se permettre une unité, et comment |
| UnitRequirements | **StepNeeds** : ce qu'une unité exige (modèle, mémoire, accélérateur possible) — `step.needs` |
| Decision (Run / Wait / Stop) | **BudgetAnswer** : Granted / Deferred / Refused |
| ExecutionProfile | **ComputeTarget** (cpu / accelerator, threads : 'default') |
| ModelLease | **ReservedModels** |
| StepScheduler | **PipelineWorker** : fait tourner la file, unité par unité |
| dossier `Throttle/` | **`ComputeBudget/`** |
| module `thermal-status` | **`device-status`** |

Renommages réalisés (série `88af97f` → `309b036`, règle : on lit le nom, on sait
ce que la classe fait) :

| Avant | Après |
|---|---|
| `DosedComputeBudget` / `NowComputeBudget` | **`BackgroundComputeBudget`** / **`OnDemandComputeBudget`**, puis fusionnés en une seule **`ComputeBudget`** : `askToRun(needs, mode)` porte le mode (`Background` / `Now` / `Live` / `OnCharge`) et `PaceRules.determinePace(state, mode)` décide |
| `BudgetPolicy` | **`PaceRules`** : `determinePace(state, mode) → PaceDecision` (run / wait / refuse), `getPauseAfter(pace, unitDurationMs)` |
| `BudgetRegime` | **`Pace`** (Full / Normal / Gentle / Paused) |
| `BudgetPreferences` | **`PaceSettings`** (le réglage Gentle pendant séance) |
| `request` / `report` | **`askToRun(needs)`** / **`settleFinishedUnit(report)`** |
| `ComputeBudgetReport` | **`UnitReport`** ; `getUntil` → **`getRetryAfter`** |
| `LoadedModelStore` | **`ModelCache`** : `load` (lève `InsufficientMemoryException`), `reserve`, `releaseReservations` |
| `AbstractComputeBudget` (héritage) | **`UnitProvisioner`** (composition) : `provision(needs, state)` |
| `BudgetClock` + `WorkerClock` | une seule **`Clock`** (`now()` / `sleep()`), implémentée par `SystemClock` |
| `DeviceSignals` / `ExpoDeviceSignals` | **`DeviceStateReader`** / **`SystemDeviceStateReader`** (`read()`) |
| `DeviceSignalSnapshot` | **`DeviceState`** ; dossier `DeviceSignals/` → **`DeviceState/`** |
| `RecordingWatch` | **`RecordingStatus`** |
| `pauseDueMs` / `deferPauseDue` | **`pauseOwedMs`** / **`deferOwedPause`** |

La raison ne se re-dérive plus : `PaceRules.determinePace(state, mode)` rend une
`PaceDecision` unique (run / wait / refuse, raison lisible une fois), le budget
l'enregistre et ne refait jamais les tests thermique/enregistrement/batterie (les
tests de raisons passent contre `PaceRules`).

---

## 1. Le constat

Le dosage a glissé dans le pipeline d'inférence :

- `PipelineWorker` lit les `DeviceStateReader`, interroge les PaceRules, mesure les
  durées et calcule les pauses : il orchestre **et** dose.
- Le contrat `Step.run(...)` exposait un `ThrottleStopToken` : les étapes
  connaissaient un concept de throttle.
- Cinq types du dossier `Throttle/` traversaient la frontière vers le
  pipeline.

Le pipeline d'inférence doit savoir exécuter des unités et rien d'autre. Le
ComputeBudget prend **toutes** les décisions, derrière la plus petite surface
possible.

## 2. L'arbre de décision complet

Un seul arbre, du haut vers le bas : arrêt → enregistrement / now → thermique
(régime) → batterie (branché / niveau) → pause du duty cycle due → besoins de
l'unité (modèle, mémoire, cible) → Granted. La pause est toujours
proportionnelle à l'unité écoulée (duty cycle), jamais un délai fixe.

```mermaid
flowchart TD
    unit[Le worker veut lancer une unité] --> stopQ{Arrêt demandé ?}
    stopQ -- oui --> stop[REFUSED - l'unité courante finit, reprise au curseur]
    stopQ -- non --> recNowQ{Enregistrement ou now ?}

    recNowQ -- now + Severe, enregistrement ou batterie < 10 % --> stop
    recNowQ -- now sinon --> full[Full - aucune pause]

    recNowQ -- enregistrement --> recLightQ{Thermique Light ou pire ?}
    recLightQ -- oui --> stop
    recLightQ -- non --> recBatQ{"Sur batterie < 50 % ?"}
    recBatQ -- oui --> stopReserve[REFUSED - BatteryReservedForRecording]
    recBatQ -- non --> prefQ{Réglage Gentle pendant séance ?}
    prefQ -- non --> stop
    prefQ -- oui --> gentle[Gentle]

    recNowQ -- hors enregistrement --> dutyModQ{Thermique Moderate ou pire ?}
    dutyModQ -- oui --> stop
    dutyModQ -- non --> dutyLightQ{Thermique Light ?}
    dutyLightQ -- oui --> gentle
    dutyLightQ -- non --> dutyPlugQ{Branché ?}
    dutyPlugQ -- oui --> full
    dutyPlugQ -- non --> dutyBatQ{"Niveau batterie ?"}
    dutyBatQ -- "inconnu ou >= 50 %" --> normal[Normal]
    dutyBatQ -- "20 à 50 %" --> dutyBatDown[Un palier vers le bas]
    dutyBatDown --> gentle
    dutyBatQ -- "< 20 %" --> stopBat[REFUSED - BatteryLow]

    full --> nextUnit[Exécuter l'unité suivante]
    gentle --> strainQ{Headroom au-dessus de 0,35 ou économie d'énergie ?}
    normal --> strainQ
    strainQ -- non --> pauseDue[Pause due - reportée au askToRun suivant]
    strainQ -- oui --> downgraded[Un palier vers le bas - Normal devient Gentle, Gentle devient STOP]
    downgraded --> pauseDueOrStop
    run[Exécuter l'unité - besoins : mode d'exécution, modèle, mémoire, cible]
    pauseDue --> chargeQ{Étape onChargeOnly et sur batterie ?}
    chargeQ -- oui --> deferredCharge[DEFERRED - ChargingRequired, réessai périodique (30 s)]
    chargeQ -- non --> needsQ{Modèle requis et non chargé ?}
    deferredCharge --> nextUnit
    run --> chargeQ
    needsQ -- oui --> memQ{Mémoire disponible suffisante ?}
    memQ -- oui --> granted[Granted - le budget charge le modèle]
    memQ -- non --> deferredMem[DEFERRED - MemoryInsufficient, sans charger le modèle]
    needsQ -- non --> accelQ{Accélérateur demandé et disponible ?}
    accelQ -- oui --> grantedAcc[Granted - backend accelerator]
    accelQ -- non --> grantedCpu[Granted - backend cpu]
    granted --> nextUnit
    grantedAcc --> nextUnit
    grantedCpu --> nextUnit
```

Règle de pause (le duty cycle) :

```
pause = durée de la dernière unité × facteur du régime
facteurs : Gentle = 1,0 (50 % d'activité) ; Normal = 0,1
plafond : 30 s
```

La pause due est soldée au moment du `settleFinishedUnit` et sort au
**`askToRun` suivant** sous forme de `Deferred` (une seule façon d'attendre, § 5).

Règles batterie (niveau 0-1 lu via expo-battery `getBatteryLevelAsync`, `-1` =
inconnu → null → **jamais bloquant** ; `addBatteryLevelListener` existe dans la
doc expo-battery si un état en cache veut des push un jour — le pull par unité
le rend inutile aujourd'hui) — la thermique reste prioritaire et appliquée
d'abord :

| Situation | Effet |
|---|---|
| branché + thermique nominal | **Full** — le seul chemin vers Full hors « maintenant » |
| branché + thermique Light ou pire | pas de Full : les règles thermiques seules (test : branché mais Light → pas de Full) |
| sur batterie ≥ 50 % | pace thermique inchangé |
| sur batterie 20 à 50 % | un palier vers le bas (Normal → Gentle, Gentle → Paused) |
| sur batterie < 20 % | Paused, raison `BatteryLow` |
| enregistrement, sur batterie < 50 % | Paused, raison `BatteryReservedForRecording` — la séance doit tenir jusqu'au bout ; branché → les règles thermiques seules s'appliquent |
| « maintenant », sur batterie < 10 % | Refused (`BatteryLow`) — une demande explicite ne doit pas tuer le téléphone |

Seuils [À CALER], constantes de classe de `PaceRules` :
`BATTERY_DOWNGRADE_LEVEL` = 0,5 ; `BATTERY_RESERVED_FOR_RECORDING_LEVEL` = 0,5 ;
`BATTERY_LOW_LEVEL` = 0,2 ; `BATTERY_CRITICAL_LEVEL` = 0,1 (`PaceRules`).
Un test par ligne de table (suite `PaceRules.test.ts`, lignes `charging`, `battery
level`, `battery reserve`, `refusal reasons`).

Sources des seuils : décisions du 19/11 (table thermique à deux niveaux, now
pas un bypass, duty cycle proportionnel). Le facteur Gentle et le plafond
seront calés par la passe device (27 fenêtres par régime). La passe device
relève aussi **le % de batterie consommé par fenêtre pour chaque régime**
(niveau lu au début et à la fin de chaque run, sur batterie) — c'est la donnée
qui calera les seuils batterie ci-dessus.

## 3. La mémoire dans la décision

Avant une unité qui exige un modèle non chargé, le budget vérifie la mémoire
disponible :

- Android : `ActivityManager.getMemoryInfo()` — `availMem`, `totalMem`,
  `lowMemory`
  (developer.android.com/reference/android/app/ActivityManager.MemoryInfo)
- iOS : `os_proc_available_memory()`
  (developer.apple.com/documentation/kernel/os_proc_available_memory),
  `ProcessInfo.physicalMemory` pour le total

Les seuils (disponible contre `estimatedRamBytes`) sont **[À TESTER]** :
`availMem` ne protège pas du low-memory killer Android. Le module ajoute donc
`isLowRamDevice()` et `totalMem` au snapshot mémoire, pour le choix du profil
« vieux téléphone », sans rien promettre de plus. Sur iOS, pas d'API
`isLowRamDevice` : estimation par seuil sur `physicalMemory`, marquée
[À TESTER].

## 4. Qui décide quoi

| Composant | Lit | Décide | Doit décider |
|---|---|---|---|
| Module `device-status` | thermique natif, mémoire, batterie | rien (source) | rien (source) |
| `SystemDeviceStateReader` | lit l'état de l'appareil une fois par unité | rien | rien |
| `Policy` | l'état lu | le pace et sa raison de refus | le pace |
| `StrainSlowdown` | l'état lu | le downgrade d'un palier sous tension (headroom, power saver) | le palier de tension |
| `Calculator` | — | l'arithmétique du cooldown | les facteurs et le cap |
| `StepJobThrottler` | tout le § 2 + § 3 | Granted / Deferred / Refused, backend, cycle de vie des modèles, cooldown dû | tout |
| PipelineWorker | la réponse du budget | rien : il exécute Granted, attend Deferred, s'arrête sur Refused — `reason` ne sert qu'au log | rien |
| Steps (vad, fenêtrage, asr) | leur `AbortSignal`, leur `ComputeTarget`, leurs `ReservedModels` | finir l'unité en cours et rendre la main | rien du budget |

Le worker ne lit jamais `reason` pour décider, seulement pour le log.

## 5. Le contrat

```ts
/** Le descripteur statique d'une étape, déclaré une fois : ce qu'elle exige
 * du téléphone (modèle, plancher mémoire, accélérateur possible) et son régime
 * d'exécution (onChargeOnly : seulement branché). Aucune donnée thermique ni
 * batterie ne traverse ce type - le budget décide, l'étape déclare. */
export class StepNeeds {
    public constructor(
        public readonly modelId: string | null,  // null : l'unité n'exige pas de modèle
        public readonly estimatedRamBytes: number,
        public readonly canUseAccelerator: boolean,
        public readonly isOnChargeOnly: boolean,
    ) {}
}

export enum AnswerKind {
    Granted = 'granted',
    Deferred = 'deferred',
    Refused = 'refused',
}

export enum ExecutionBackend {
    Cpu = 'cpu',
    Accelerator = 'accelerator',
}

/** Ce que l'unité reçoit avec son AbortSignal. */
export class ComputeTarget {
    public readonly backend: ExecutionBackend;
    /** Tant que le resize du pool n'est pas sûr (×2 et ×3 corrompent
     * l'encodeur — archive/bench-threadpool), 'default' est la SEULE valeur
     * autorisée ; toute autre valeur est rejetée (test). */
    public readonly threads: 'default';
}

/** Les modèles chargés que l'unité emprunte, accès typé via models.get(...).
 * Le budget ne décharge jamais un modèle emprunté : l'emprunt se termine à
 * settleFinishedUnit (test : pression mémoire pendant une unité -> pas de
 * déchargement avant settleFinishedUnit, possible après). */
export class ReservedModels { /* ... */ }

export class BudgetAnswer {
    public static granted(target: ComputeTarget, models: ReservedModels): BudgetAnswer;
    /** until : la promesse construite par le budget (délai, branchement, fin
     * d'enregistrement, refroidissement) - aucun événement d'appareil hors de
     * ComputeBudget/. */
    public static deferred(reason: DeferredReason, until: Promise<void>): BudgetAnswer;
    public static refused(reason: RefusedReason): BudgetAnswer;
    public isGranted(): boolean;
}

/** Le guichet. Le worker ne connaît que cette interface. */
export interface ComputeBudget {
    askToRun(needs: StepNeeds): Promise<BudgetAnswer>;
    /** Enregistre la durée et l'issue, sans jamais attendre ; rend
     * les modèles empruntés et enregistre la pause due. */
    settleFinishedUnit(stepKey: StepKey, outcome: UnitReport): Promise<void>;
}
```

- La boucle du worker se lit ainsi :

```ts
const answer = await computeBudget.askToRun(step.needs);
if (answer.isGranted()) {
    await step.runUnit(encounterId, cursor, answer.target, answer.models, signal);
    computeBudget.settleFinishedUnit(step.key, UnitReport.create(durationMs, succeeded));
}
```

- **Une seule façon d'attendre** : `settleFinishedUnit` n'attend jamais. La pause du duty
  cycle sort du `askToRun` suivant sous forme de `Deferred` ; le worker fait
  `await Promise.race([until, abort.signal])` puis redemande. Un seul chemin
  d'attente, toujours interruptible. L'arrêt est porté par le worker :
  `requestStop` interrompt l'unité en cours et arrête la boucle sans redemander au
  guichet.
- **Le now** est un autre ComputeBudget derrière la même interface : il ignore
  le budget, refuse toujours Severe-or-worse et l'enregistrement.
- **AbortSignal standard pendant l'unité** : un appel = une unité, donc
  l'étape vérifie `signal.aborted` pendant l'unité (entre les pas de
  décodage, entre les blocs de VAD). Une unité avortée ne persiste rien.
- **Continuité de lecture** : un lecteur séquentiel par créneau, `release()`
  pour rendre la main — inchangé.
- **Mode d'exécution onCharge par étape** : l'étape déclare `isOnChargeOnly`
  dans son `StepNeeds`, la file enregistre l'item `onCharge`, et le budget
  difère (`Deferred - ChargingRequired`, réessai périodique de 30 s — les
  signaux sont en pull, pas d'événement « branchement ») tant que le téléphone
  n'est pas branché, sans charger le modèle. Le worker ne lit jamais le mode.
- **Checkpoint** : `runUnit` retourne le nouveau curseur, le worker le
  persiste sur le QueueItem. Un crash entre le flush des outputs (étape) et
  le flush du curseur (worker) est sûr : rejouer une unité ne duplique jamais
  de résultat (idempotence par fenêtre, replacée par plage).

## 6. Cycle de vie du modèle — derrière le budget (plan § 5)

Les étapes ne chargent ni ne déchargent elles-mêmes :

- charger au premier `Granted` d'une étape dont `modelId` n'est pas encore
  résolu (`ModelCache.load`, qui lève `InsufficientMemoryException` quand la
  mémoire connue reste en deçà du besoin après éviction) ;
- décharger sur inactivité ou à la demande du budget (pression mémoire,
  enregistrement sur téléphone à RAM limitée — `ModelCache.releaseReservations` puis éviction) ;
- jamais un modèle emprunté (§ 5, `ReservedModels`) ;
- la mémoire disponible entre dans la décision **avant** tout chargement.

## 7. Le module de signaux de l'appareil

Le module natif `thermal-status` devient `device-status` : il ajoute la
mémoire disponible aux signaux qu'il expose déjà (thermique, headroom).
Kotlin : `ActivityManager.getMemoryInfo()` + `isLowRamDevice()` ; Swift :
`os_proc_available_memory()` + estimation `isLowRamDevice` [À TESTER].
Même structure isomorphe que le thermique (port + mapper + `platform/`).

## 8. Le mouvement de code

Mécanique, par-dessus des tests verts, en commits séparés :

1. **Renommage du module natif** : `thermal-status` → `device-status`
   (dossier, package, pod, namespaces, wrapper TS), façade `DeviceStatus`,
   plus les signaux mémoire (`availableBytes`, `totalBytes`,
   `isLowRamDevice`) — Kotlin + Swift isomorphes, tests.
2. **Le budget** : `ComputeBudget/` (interface + `BudgetAnswer` +
   `ComputeTarget` + `StepNeeds` + `ReservedModels` + `PaceRules` +
   `UnitProvisioner` + `ModelCache` + la `Clock` unique) — tous les tests de
   comportement passent contre le budget, plus
   les nouveaux : mémoire insuffisante → `Deferred` sans charger le modèle ;
   accélérateur demandé mais indisponible → `Granted` sur cpu ;
   `threads !== 'default'` → rejeté ; pression mémoire pendant une unité →
   pas de déchargement avant `settleFinishedUnit` ; chaque ligne de la table
   batterie (dont branché mais thermique Light → pas de Full) ; une étape
   `onChargeOnly` sur batterie → `Deferred - ChargingRequired` sans charger le
   modèle, branchée → Granted, et l'item `QueueItem` porte le mode déclaré.
3. **Le worker et les étapes** : `PipelineWorker.processPending()`,
   `runUnit(encounterId, cursor, target, models, signal)` avec `AbortSignal`,
   checkpoint par retour de curseur, test d'architecture (le pipeline et les
   étapes n'importent de `ComputeBudget/` que l'interface et les types
   `StepNeeds` / `BudgetAnswer` / `ComputeTarget` / `ReservedModels`).

## 9. Ce que ce document ne change pas

- Les seuils, la table thermique, les facteurs : décisions déjà prises.
- Le test d'activation Gentle (10 min réelles, zéro échantillon manquant).
- La preuve device (27 fenêtres par régime).
- Le cycle de lecture du `RecordingSampleReader` (un lecteur séquentiel par
  créneau, `release()` pour rendre la main).
