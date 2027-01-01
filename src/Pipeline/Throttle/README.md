# Throttle

The admission desk the pipeline worker asks before every step job
(`docs/plan-compute-budget.md` § 5): can the phone afford this job, and how.
The pace policy decides from the device signals and the execution mode; the
throttle turns a wait into one postponement, pays the remaining cooldown debt,
reserves the models and the compute target, and learns the cooldown ratio from
the finished jobs.

**One class holds memory: `StepJobThrottler`**, under named values. Every
other class is a stateless actor or the per-pass working object.

## Vocabulary

- **Permission** — the answer to one job request: `Grant`, `Postponement` or
  `Refusal` (`Value/Permission`).
- **Pace** — how fast the phone may work: `Full`, `Normal`, `Gentle`, `Paused`.
- **Cooldown** — the rest owed after a job and its learning (`Cooldown/`).
- **Postponement** — why the job waits, until which condition, how long, and
  the `elapsed` promise with the trigger that ended it (`Postponement/`).
- **Cooling recheck** — the learned cooling probe the next request consumes
  once after a cooling wait.
- **Strain latch** — the hysteresis of the measured thermal headroom.

## Actors

Stateless, registered in the Container, in call order.

| File | Role |
|---|---|
| `Pace/Policy` | The decision table from the phone state to a pace: `decide(state, mode, strainLatch)` answers a `Ruling` (the decision and the latch it leaves). |
| `Pace/StrainSlowdown` | Slows the pace one level down under a measured headroom past the downgrade threshold (with its release hysteresis) or an active power saver. |
| `Postponement/Scheduler` | Turns a wait into its single `Postponement`: the charger on the battery event, the cooling wait racing the thermal event against the learned probe, the session end and power saver on the re-check delay, the cooldown and resource retries on their delays. |
| `Resource/Reserver` | Loads what an admitted job needs within the known memory reading, reserves the capabilities right after the load and picks the compute target; a shortage answers `Shortage`, a failing probe releases the reservation. |
| `Cooldown/Calculator` | The cooldown arithmetic of a finished job: pace and reading give a factor and a capped duration, an unknown reading owes the full factor of the pace. |
| `Cooldown/BrakeDetector` | Reads one finished job's signals (cooling wait, thermal rise, measured headroom, power saver, RTF drift) and answers the brake reason; it tracks the last thermal plateau in the pass accumulator. |
| `Cooldown/RatioAdjuster` | The AIMD ratio rule: brake fast (+0.10, hold-off armed), promote slowly (−0.05 after six stable jobs, never inside a hold-off); it holds no memory. RTF drift is evaluated only on a new long ASR segment and needs three fresh long segments after a drift brake. |
| `Telemetry` | The throttle's logs and tuning journal: asked job, cooling probe, thermal pace change, finished job, stale-session unload and error-path notices. |

## Working object

| File | Holds |
|---|---|
| `Cooldown/PassAccumulator` | One pass's mutable counters: jobs per power source, stable streak, hold-off, last thermal plateau, long-segment RTF window (since the last drift brake too), thermal spread. The throttle creates a fresh one per pass through `Container.factory(PassAccumulator)`. |

## Values

Immutable data with their own small rules, no I/O, no orchestration.

| Group | Classes |
|---|---|
| Request (`Value/`) | `Permission` (`Grant \| Postponement \| Refusal`), `JobSlot` (`JobSlotPhase`), `PassReport`, `Verdict`, `StepDemand`, `ComputeTarget` (`ExecutionBackend`), `RefusedReason`, `JobAdmission` (the collaborators of the admission: device reading, pace policy, scheduler, reserver), `CooldownLearning` (the collaborators of the cooldown: calculator, ratio adjuster, calibration and step duration repositories, pass accumulator factory) |
| Pace (`Pace/Value/`) | `Pace`, `PaceDecision` (`GrantedPace \| WaitingPace \| RefusedPace`), `Ruling`, `StrainLatch`, `GrantedThermalPace`, `Preference` |
| Postponement (`Postponement/Value/`) | `Postponement`, `WaitReason`, `ResumeCondition`, `WaitTrigger`, `CoolingRecheck` |
| Resource (`Resource/Value/`) | `ReservationAttempt` (`Reservation \| Shortage`) |
| Cooldown (`Cooldown/Value/`) | `Cooldown`, `Debt`, `LearnedCalibration`, `LearnedRatio`, `RtfBaseline`, `Observation`, `Adjustment`, `RatioChange`, `RatioChangeReason` |

## The facade

`StepJobThrottler` holds the only memory of the folder: the job slot (at most
one job in flight), the cooldown debt (a monotonic deadline that only its
remaining part makes pay), the cooling recheck, the strain latch, the last
granted thermal pace, the last cooldown, the learned calibration and the pass accumulator.
Its public methods are `askPermission`, `reportFinished`, `endPass` (answers the
folded `PassReport`), `unloadCapabilitiesForStaleSession`,
`restoreCalibration`, `resetLearning` and `getCalibration`.

## Not here

`FinishedStepJob` (`Orchestration/Value`) is the finished-job report the
worker sends; `StepJobTiming` (`Step/Value`) carries an ASR segment's measures;
`AdaptiveDutyCycleCalibration` (`src/Entity`) is the persisted learned row,
owned by its repository.
