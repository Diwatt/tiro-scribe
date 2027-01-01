# Orchestration

Owns the background processing: the cold start, the step graph and its queue, the one processing
loop, the retry of a failed pass, and the read-only publication the dev tooling observes.

## Actors

In call order.

| File | Role |
|---|---|
| `PipelineBootstrapper` | The cold start: measures the recordings a crash left interrupted, gives every encounter its queue rows and replays the steps stamped with an outdated model version. Throws on failure, the caller decides how the app survives a failed boot. |
| `BootTuning` | The device tuning of the cold start: restores the learned duty-cycle profile into the throttle, then journals the boot on the hardware it runs on. An unreadable profile leaves the neutral start in place. |
| `InterruptedRecordingRecoverer` | The boot-time handling of a session a crash cut short: reads what the encrypted file actually carries, moves the encounter to `ToProcess` with the interruption signal, and leaves a still-live capture alone. |
| `StepGraph` | The declared step graph: which step serves a key, the creation order, which steps a model-version change resets. Validated at construction — a duplicate key, a missing dependency or a cycle fail before anything is scheduled. |
| `StepQueue` | Creates the `QueueItem` of every registered step for an encounter, idempotently, and backfills existing encounters so a step added later gets its item too. The execution mode comes from the injected `ProcessingProfile`. |
| `StepInvalidator` | Rewinds a changed step, its descendants and the upstream steps that produced nothing, in one flush; owns the startup invalidation and never auto-invalidates a legacy stamp. |
| `PipelineLifecycle` | Reacts to the signals (recording start/stop, fresh model, foreground return, due retry, background grant): pauses or resumes the processing. `start()` and `enqueueEncounter()` are fire-and-forget. |
| `ProcessingLoop` | The single processing guarantee: at most one loop runs, a request issued while it processes is honoured on exit, and `waitUntilIdle()` awaits the processed queue. A failure and a success are only signals to the lifecycle. |
| `PipelineWorker` | Processes the processable step jobs of the graph, one step job per throttle call: runs a granted step job with an `AbortSignal`, honors a wait interruptibly, stops on a refusal, checkpoints the returned cursor. |
| `FailedStepRetrier` | The delayed retry of a failed pass: one timer per failure, walked through a backoff (2 → 5 → 15 min, capped at 30). `stop()` is one-way per lifecycle run. |
| `PipelineActivity` | The read-only publication of what the pipeline is doing: writers publish a fresh copy, observers read `getReading()` or subscribe. A phase other than Waiting is never published with a wait attached. |

## Values (`Value/`)

Data with their own small rules, no I/O, no orchestration.

| Stage | Classes |
|---|---|
| Step job | `ReservedStepJob` (the step job reserved on the queue and ready for the throttle call), `ActivityStepJob` (the step job running at the moment), `FinishedStepJob` (the last step job run to its end) |
| Wait | `ActivityWait` (the throttle's reason, the resume condition, the planned duration) |
| Publication | `PipelineActivityReading` (+ `ActivityPhase`: idle, processing, waiting, paused), `ProcessingPublication` (the activity and the finished-step announcer the orchestration publishes to) |
| Encounter view | `EncounterProcessingStatus` (+ `…Kind`, derived from the queue items), `EncounterProgress` (how far the background processing went), `TranscriptionCoverage` (the speech turns and summary blocks the persisted transcription already carries), `EncounterDurationForecast` (the per-step duration forecast of one encounter), `EncounterStorage` (the encounter rows, queue rows and audio files a pass works on) |
| Signals | `ProcessingSignal` (the recording status, the model installation announcer and the app state observer the lifecycle subscribes to), `BackgroundGrantAccounting` (the lease coordinator, the clock and the journal of the granted background periods) |
| Configuration | `ProcessingProfile` (the execution mode written on every `QueueItem`) |

## Not here

`QueueItem`, `Encounter` and `StepKey` (`src/Entity`) are the persisted records. `Step`
(`src/Pipeline/Step`) declares the graph nodes; the steps themselves live in their own folder.
