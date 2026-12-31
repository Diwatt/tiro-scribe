/// Deterministic scenarios exported as ITF traces by `pnpm run quint:traces`.
/// Each run is replayed against the real orchestration classes by
/// tests/Pipeline/Orchestration/AudioLifecycle.property.test.ts.
module audio_lifecycle_traces {
  import audio_lifecycle.* from "./AudioLifecycle"

  run crashDuringShredTest =
    init
      .then(runJob(VAD))
      .then(runJob(VAD))
      .then(runJob(ASR))
      .then(failDestroy)
      .then(runJob(ASR))
      .then(crash)
      .then(restart(SUMMARY))
      .then(runJob(SUMMARY))

  run bumpVersionRestartTest =
    init
      .then(runJob(VAD))
      .then(bumpVersion(VAD))
      .then(runJob(VAD))
      .then(runJob(VAD))
      .then(runJob(ASR))
      .then(runJob(ASR))
      .then(runJob(SUMMARY))

  run pauseResumeTest =
    init
      .then(runJob(VAD))
      .then(runJob(VAD))
      .then(pause)
      .then(resume)
      .then(failJob(ASR))
      .then(runJob(ASR))
      .then(runJob(ASR))
      .then(runJob(SUMMARY))

  run pausedBumpVersionTest =
    init
      .then(runJob(VAD))
      .then(pause)
      .then(bumpVersion(VAD))
      .then(runJob(VAD))
      .then(runJob(VAD))
      .then(runJob(ASR))
      .then(runJob(ASR))
      .then(runJob(SUMMARY))

  run failedShredCaughtAtBootTest =
    init
      .then(runJob(VAD))
      .then(runJob(VAD))
      .then(runJob(ASR))
      .then(failDestroy)
      .then(runJob(ASR))
      .then(restart(VAD))
}
