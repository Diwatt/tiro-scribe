# ComputeBudget — arbre de décision et frontière d'isolation

Statut : document de conception. Codé et testé : les sections 2 à 7 (policy, signaux,
scheduler dosé — commits `2ac0569`, `573a3b8` ; module `device-status` avec les signaux
mémoire — `6488692` ; le guichet — `9090427` ; le worker et les étapes derrière le
contrat — `10e5cac`). Le test d'architecture de la frontière est
`tests/Architecture/ComputeBudgetFrontier.test.ts`. Les décisions thermiques elles-mêmes
ne changent pas (plan pipeline § 4, décisions du 19/11).

Noms retenus (règle : on lit le nom, on sait ce que la classe fait) :

| Avant | Après |
|---|---|
| AdmissionGate | **ComputeBudget** : décide si le téléphone peut se permettre une unité, et comment |
| UnitRequirements | **UnitNeeds** : ce qu'une unité exige (modèle, mémoire, accélérateur possible) |
| Decision (Run / Wait / Stop) | **BudgetAnswer** : Granted / Deferred / Refused |
| ExecutionProfile | **ComputeTarget** (cpu / accelerator, threads : 'default') |
| ModelLease | **BorrowedModels** |
| StepScheduler | **PipelineWorker** : fait tourner la file, unité par unité |
| dossier `Throttle/` | **`ComputeBudget/`** |
| module `thermal-status` | **`device-status`** |

Renommages internes proposés (même règle, veto possible) : `ThrottlePolicy` →
**`BudgetPolicy`** (la table des § 2), `ThrottleRegime` → **`BudgetRegime`**
(Full/Normal/Gentle/Paused), `ThrottlePreferences` → **`BudgetPreferences`**
(le réglage Gentle pendant séance), `SchedulerClock` → **`BudgetClock`** (le
temps du budget : mesure des durées et construction des `Deferred`).
`DeviceSignals`, `DeviceSignalSnapshot`, `RecordingWatch`,
`ThermalStatusMapper`, les classes `Thermal*` du module natif disent déjà ce
qu'elles font : inchangés.

---

## 1. Le constat

Le dosage a glissé dans le pipeline d'inférence :

- `StepScheduler` lit les `DeviceSignals`, interroge la policy, mesure les
  durées et calcule les pauses : il orchestre **et** dose.
- Le contrat `Step.run(...)` exposait un `ThrottleStopToken` : les étapes
  connaissaient un concept de throttle.
- Cinq types du dossier `Throttle/` traversaient la frontière vers le
  pipeline.

Le pipeline d'inférence doit savoir exécuter des unités et rien d'autre. Le
ComputeBudget prend **toutes** les décisions, derrière la plus petite surface
possible.

## 2. L'arbre de décision complet

Un seul arbre, du haut vers le bas : arrêt → enregistrement / now / thermique
(régime) → pause du duty cycle due → besoins de l'unité (modèle, mémoire,
cible) → Granted. La pause est toujours proportionnelle à l'unité écoulée
(duty cycle), jamais un délai fixe.

```mermaid
flowchart TD
    unit[Le worker veut lancer une unité] --> stopQ{Arrêt demandé ?}
    stopQ -- oui --> stop[REFUSED - l'unité courante finit, reprise au curseur]
    stopQ -- non --> recNowQ{Enregistrement ou now ?}

    recNowQ -- now + Severe ou enregistrement --> stop
    recNowQ -- now sinon --> full[Full - aucune pause]

    recNowQ -- enregistrement --> recLightQ{Thermique Light ou pire ?}
    recLightQ -- oui --> stop
    recLightQ -- non --> prefQ{Réglage Gentle pendant séance ?}
    prefQ -- non --> stop
    prefQ -- oui --> gentle[Gentle]

    recNowQ -- hors enregistrement --> dutyModQ{Thermique Moderate ou pire ?}
    dutyModQ -- oui --> stop
    dutyModQ -- non --> dutyLightQ{Thermique Light ?}
    dutyLightQ -- oui --> gentle
    dutyLightQ -- non --> normal[Normal]

    full --> nextUnit[Exécuter l'unité suivante]
    gentle --> strainQ{Headroom au-dessus de 0,35 ou économie d'énergie ?}
    normal --> strainQ
    strainQ -- non --> pauseDue[Pause due - reportée au request suivant]
    strainQ -- oui --> downgraded[Un palier vers le bas - Normal devient Gentle, Gentle devient STOP]
    downgraded --> pauseDueOrStop
    run[Exécuter l'unité - besoins : modèle, mémoire, cible]
    pauseDue --> needsQ{Modèle requis et non chargé ?}
    run --> nextUnit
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

La pause due est enregistrée au moment du `report` et sort au **`request`
suivant** sous forme de `Deferred` (une seule façon d'attendre, § 5).

Sources des seuils : décisions du 19/11 (table thermique à deux niveaux, now
pas un bypass, duty cycle proportionnel). Le facteur Gentle et le plafond
seront calés par la passe device (27 fenêtres par régime).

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
| ComputeBudget | tout le § 2 + § 3 | Granted / Deferred / Refused, backend, cycle de vie des modèles, pause due | tout |
| PipelineWorker | la réponse du budget | rien : il exécute Granted, attend Deferred, s'arrête sur Refused — `reason` ne sert qu'au log | rien |
| Steps (vad, fenêtrage, asr) | leur `AbortSignal`, leur `ComputeTarget`, leurs `BorrowedModels` | finir l'unité en cours et rendre la main | rien de budget |

Le worker ne lit jamais `reason` pour décider, seulement pour le log.

## 5. Le contrat

```ts
/** Le descripteur statique d'une étape, déclaré une fois : aucune donnée
 * thermique ni batterie ne traverse ce type. */
export class UnitNeeds {
    public constructor(
        public readonly modelId: string | null,  // null : l'unité n'exige pas de modèle
        public readonly estimatedRamBytes: number,
        public readonly canUseAccelerator: boolean,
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

/** Les modèles chargés que l'unité emprunte, accès typé models.get(...).
 * Le budget ne décharge jamais un modèle emprunté : l'emprunt se termine au
 * report (test : pression mémoire pendant une unité -> pas de déchargement
 * avant report, possible après). */
export class BorrowedModels { /* ... */ }

export class BudgetAnswer {
    public static granted(target: ComputeTarget, models: BorrowedModels): BudgetAnswer;
    /** until : la promesse construite par le budget (délai, branchement, fin
     * d'enregistrement, refroidissement) - aucun événement d'appareil hors de
     * ComputeBudget/. */
    public static deferred(reason: DeferredReason, until: Promise<void>): BudgetAnswer;
    public static refused(reason: RefusedReason): BudgetAnswer;
    public isGranted(): boolean;
}

/** Le guichet. Le worker ne connaît que cette interface. */
export interface ComputeBudget {
    request(needs: UnitNeeds): Promise<BudgetAnswer>;
    /** Enregistre la durée et l'issue, sans jamais attendre ; clôt
     * l'emprunt de modèles et enregistre la pause due. */
    report(stepKey: StepKey, outcome: { durationMs: number; succeeded: boolean }): Promise<void>;
}
```

- La boucle du worker se lit ainsi :

```ts
const answer = await computeBudget.request(step.needs);
if (answer.isGranted()) {
    await step.runUnit(encounterId, cursor, answer.target, answer.models, signal);
    computeBudget.report(step.key, { durationMs, succeeded });
}
```

- **Une seule façon d'attendre** : `report` n'attend jamais. La pause du duty
  cycle sort du `request` suivant sous forme de `Deferred` ; le worker fait
  `await Promise.race([until, abort.signal])` puis redemande. Un seul chemin
  d'attente, toujours interruptible. L'arrêt est porté par le worker :
  `requestStop` aborte l'unité en cours et arrête la boucle sans redemander au
  guichet.
- **Le now** est un autre ComputeBudget derrière la même interface : il ignore
  le budget, refuse toujours Severe-or-worse et l'enregistrement.
- **AbortSignal standard pendant l'unité** : un appel = une unité, donc
  l'étape vérifie `signal.aborted` pendant l'unité (entre les pas de
  décodage, entre les blocs de VAD). Une unité avortée ne persiste rien.
- **Continuité de lecture** : un lecteur séquentiel par créneau, `release()`
  pour rendre la main — inchangé.
- **Checkpoint** : `runUnit` retourne le nouveau curseur, le worker le
  persiste sur le QueueItem. Un crash entre le flush des outputs (étape) et
  le flush du curseur (worker) est sûr : rejouer une unité ne duplique jamais
  de résultat (idempotence par fenêtre, replacée par plage).

## 6. Cycle de vie du modèle — derrière le budget (plan § 5)

Les étapes ne chargent ni ne déchargent elles-mêmes :

- charger au premier `Granted` d'une étape dont `modelId` n'est pas encore
  résolu ;
- décharger sur inactivité ou à la demande du budget (pression mémoire,
  enregistrement sur téléphone à RAM limitée) ;
- jamais un modèle emprunté (§ 5, `BorrowedModels`) ;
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
   `ComputeTarget` + `UnitNeeds` + `BorrowedModels` + policy/régime/clock
   renommés) — tous les tests de comportement passent contre le budget, plus
   les nouveaux : mémoire insuffisante → `Deferred` sans charger le modèle ;
   accélérateur demandé mais indisponible → `Granted` sur cpu ;
   `threads !== 'default'` → rejeté ; pression mémoire pendant une unité →
   pas de déchargement avant `report`.
3. **Le worker et les étapes** : `PipelineWorker.processPending()`,
   `runUnit(encounterId, cursor, target, models, signal)` avec `AbortSignal`,
   checkpoint par retour de curseur, test d'architecture (le pipeline et les
   étapes n'importent de `ComputeBudget/` que l'interface et les types
   `UnitNeeds` / `BudgetAnswer` / `ComputeTarget` / `BorrowedModels`).

## 9. Ce que ce document ne change pas

- Les seuils, la table thermique, les facteurs : décisions déjà prises.
- Le test d'activation Gentle (10 min réelles, zéro échantillon manquant).
- La preuve device (27 fenêtres par régime).
- Le cycle de lecture du `RecordingSampleReader` (un lecteur séquentiel par
  créneau, `release()` pour rendre la main).
