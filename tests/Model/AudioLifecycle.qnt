/// Audio lifecycle of one encounter: its encrypted recording, its three steps and
/// every event the app can suffer. Event and step names are those of
/// tests/Pipeline/Orchestration/AudioLifecycle.property.test.ts, so a faulty
/// sequence found here replays there. An event is atomic: the crash separates two
/// events (the interrupted write interleaving belongs to the lot 20 property).
/// One restart rewinds one outdated step; the boot loop walks the remaining ones.
module audio_lifecycle {

  pure val VAD = "vad"
  pure val ASR = "asr"
  pure val SUMMARY = "summary"
  pure val STEPS = Set(VAD, ASR, SUMMARY)

  /// Declared jobs per step: two for each audio step, one for the summary.
  pure val NB_JOBS = Map(VAD -> 2, ASR -> 2, SUMMARY -> 1)
  pure val IS_AUDIO_REQUIRED = Map(VAD -> true, ASR -> true, SUMMARY -> false)

  pure val RUN = "run"
  pure val FAIL_JOB = "fail-job"
  pure val PAUSE = "pause"
  pure val RESUME = "resume"
  pure val CRASH = "crash"
  pure val RESTART = "restart"
  pure val BUMP_VERSION = "bump-version"
  pure val FAIL_DESTROY = "fail-destroy"
  pure val NO_STEP = "none"

  /// Jobs persisted per step, its output, its queue item and its model version.
  var cursor: str -> int
  var hasOutput: str -> bool
  var isCompleted: str -> bool
  var hasEverProduced: str -> bool
  var isOutdated: str -> bool

  /// The encrypted recording, the shred, the process.
  var isAudioOnDisk: bool
  var isFailNextDestroy: bool
  var isCrashed: bool
  var isPaused: bool
  var isRunToggled: bool
  var isRestartToggled: bool
  var lastEvent: str
  var lastStep: str

  pure def dependsOn(stepKey: str): Set[str] =
    if (stepKey == VAD) Set()
    else if (stepKey == ASR) Set(VAD)
    else Set(ASR)

  pure def isJobReady(cursorState: str -> int, outputState: str -> bool, stepKey: str): bool =
    cursorState.get(stepKey) < NB_JOBS.get(stepKey)
      and dependsOn(stepKey).forall(dependency => outputState.get(dependency))

  /// The step plus every step consuming its output (StepGraph.computeStepsToReset).
  pure def descendantsToReset(stepKey: str): Set[str] =
    if (stepKey == VAD) Set(VAD, ASR, SUMMARY)
    else if (stepKey == ASR) Set(ASR, SUMMARY)
    else Set(SUMMARY)

  /// Ancestors walked back only while they produced nothing (StepInvalidator).
  pure def ancestorsWithoutOutput(outputState: str -> bool, stepKey: str): Set[str] =
    if (stepKey == VAD) Set()
    else if (stepKey == ASR) (if (outputState.get(VAD)) Set() else Set(VAD))
    else (if (outputState.get(ASR)) Set() else (if (outputState.get(VAD)) Set(ASR) else Set(ASR, VAD)))

  pure def stepsToRewind(outputState: str -> bool, stepKey: str): Set[str] =
    descendantsToReset(stepKey).union(ancestorsWithoutOutput(outputState, stepKey))

  pure def needsAudio(toReset: Set[str]): bool =
    toReset.exists(stepKey => IS_AUDIO_REQUIRED.get(stepKey))

  pure def canRecompute(outputState: str -> bool, hasAudio: bool, stepKey: str): bool =
    if (stepKey == SUMMARY) outputState.get(ASR) or hasAudio
    else hasAudio

  pure def isAudioReleasedOf(completedState: str -> bool): bool =
    STEPS.forall(stepKey => not(IS_AUDIO_REQUIRED.get(stepKey)) or completedState.get(stepKey))

  pure def cursorAfterRewind(cursorState: str -> int, toReset: Set[str]): str -> int =
    cursorState
      .set(VAD, if (toReset.contains(VAD)) 0 else cursorState.get(VAD))
      .set(ASR, if (toReset.contains(ASR)) 0 else cursorState.get(ASR))
      .set(SUMMARY, if (toReset.contains(SUMMARY)) 0 else cursorState.get(SUMMARY))

  pure def boolMapAfterRewind(state: str -> bool, toReset: Set[str]): str -> bool =
    state
      .set(VAD, state.get(VAD) and not(toReset.contains(VAD)))
      .set(ASR, state.get(ASR) and not(toReset.contains(ASR)))
      .set(SUMMARY, state.get(SUMMARY) and not(toReset.contains(SUMMARY)))

  /// A boot rewrite: rewind the outdated step while the R1 audio guard allows it,
  /// then shred the released recording (AudioDestroyer, AbandonedAudioDestroyer).
  pure def boot(
    cursorState: str -> int,
    outputState: str -> bool,
    completedState: str -> bool,
    outdatedState: str -> bool,
    audioOnDisk: bool,
    failNextDestroy: bool,
    stepKey: str,
  ): {
    cursor: str -> int,
    output: str -> bool,
    completed: str -> bool,
    outdated: str -> bool,
    audioOnDisk: bool,
    failNextDestroy: bool,
  } = {
    val toReset = stepsToRewind(outputState, stepKey)
    val rewinds = outdatedState.get(stepKey) and (not(needsAudio(toReset)) or audioOnDisk)
    val nextCursor = if (rewinds) cursorAfterRewind(cursorState, toReset) else cursorState
    val nextOutput = if (rewinds) boolMapAfterRewind(outputState, toReset) else outputState
    val nextCompleted = if (rewinds) boolMapAfterRewind(completedState, toReset) else completedState
    val nextOutdated = if (rewinds) boolMapAfterRewind(outdatedState, toReset) else outdatedState
    val attemptsShred = isAudioReleasedOf(nextCompleted) and audioOnDisk
    {
      cursor: nextCursor,
      output: nextOutput,
      completed: nextCompleted,
      outdated: nextOutdated,
      audioOnDisk: audioOnDisk and not(attemptsShred and not(failNextDestroy)),
      failNextDestroy: if (attemptsShred) false else failNextDestroy,
    }
  }

  action init: bool = all {
    cursor' = Map(VAD -> 0, ASR -> 0, SUMMARY -> 0),
    hasOutput' = Map(VAD -> false, ASR -> false, SUMMARY -> false),
    isCompleted' = Map(VAD -> false, ASR -> false, SUMMARY -> false),
    hasEverProduced' = Map(VAD -> false, ASR -> false, SUMMARY -> false),
    isOutdated' = Map(VAD -> false, ASR -> false, SUMMARY -> false),
    isAudioOnDisk' = true,
    isFailNextDestroy' = false,
    isCrashed' = false,
    isPaused' = false,
    isRunToggled' = false,
    isRestartToggled' = false,
    lastEvent' = RESTART,
    lastStep' = NO_STEP,
  }

  /// One job: the cursor advances, the output appears, and the shred runs when this
  /// item was the last audio step to complete (StepJobRunner.persistNewCursor).
  action runJob(stepKey: str): bool = {
    val nextCursor = cursor.set(stepKey, cursor.get(stepKey) + 1)
    val nextCompleted = isCompleted.set(stepKey, nextCursor.get(stepKey) == NB_JOBS.get(stepKey))
    val isStepJustCompleted = nextCompleted.get(stepKey) and not(isCompleted.get(stepKey))
    val attemptsShred = isStepJustCompleted and isAudioReleasedOf(nextCompleted) and isAudioOnDisk
    all {
      not(isCrashed),
      not(isPaused),
      isJobReady(cursor, hasOutput, stepKey),
      not(IS_AUDIO_REQUIRED.get(stepKey)) or isAudioOnDisk,
      cursor' = nextCursor,
      hasOutput' = hasOutput.set(stepKey, true),
      isCompleted' = nextCompleted,
      hasEverProduced' = hasEverProduced.set(stepKey, true),
      isOutdated' = isOutdated.set(stepKey, false),
      isAudioOnDisk' = (isAudioOnDisk and not(attemptsShred and not(isFailNextDestroy))),
      isFailNextDestroy' = if (attemptsShred) false else isFailNextDestroy,
      isCrashed' = isCrashed,
      isPaused' = isPaused,
      isRunToggled' = not(isRunToggled),
      isRestartToggled' = isRestartToggled,
      lastEvent' = RUN,
      lastStep' = stepKey,
    }
  }

  /// One failed job (StepJobRunner.markStepJobFailed): the cursor and the audio stay
  /// where they were, the next pass retries the same job.
  action failJob(stepKey: str): bool = all {
    not(isCrashed),
    not(isPaused),
    isJobReady(cursor, hasOutput, stepKey),
    not(IS_AUDIO_REQUIRED.get(stepKey)) or isAudioOnDisk,
    cursor' = cursor,
    hasOutput' = hasOutput,
    isCompleted' = isCompleted,
    hasEverProduced' = hasEverProduced,
    isOutdated' = isOutdated,
    isAudioOnDisk' = isAudioOnDisk,
    isFailNextDestroy' = isFailNextDestroy,
    isCrashed' = isCrashed,
    isPaused' = isPaused,
    isRunToggled' = isRunToggled,
    isRestartToggled' = isRestartToggled,
    lastEvent' = FAIL_JOB,
    lastStep' = stepKey,
  }

  /// A fresh process over the same database (PipelineBootstrapper): the missing
  /// items are recreated (idempotent, one item per step), one outdated step is
  /// rewound, the abandoned audio is swept.
  action restart(stepKey: str): bool = {
    val nextState = boot(cursor, hasOutput, isCompleted, isOutdated, isAudioOnDisk, isFailNextDestroy, stepKey)
    all {
      cursor' = nextState.cursor,
      hasOutput' = nextState.output,
      isCompleted' = nextState.completed,
      isOutdated' = nextState.outdated,
      hasEverProduced' = hasEverProduced,
      isAudioOnDisk' = nextState.audioOnDisk,
      isFailNextDestroy' = nextState.failNextDestroy,
      isCrashed' = false,
      isPaused' = false,
      isRunToggled' = isRunToggled,
      isRestartToggled' = not(isRestartToggled),
      lastEvent' = RESTART,
      lastStep' = stepKey,
    }
  }

  /// A model version replaced: the boot that follows rewinds the outdated step
  /// and resumes a fresh process.
  action bumpVersion(stepKey: str): bool = {
    val nextState = boot(
      cursor,
      hasOutput,
      isCompleted,
      isOutdated.set(stepKey, true),
      isAudioOnDisk,
      isFailNextDestroy,
      stepKey,
    )
    all {
      not(isCrashed),
      cursor' = nextState.cursor,
      hasOutput' = nextState.output,
      isCompleted' = nextState.completed,
      isOutdated' = nextState.outdated,
      hasEverProduced' = hasEverProduced,
      isAudioOnDisk' = nextState.audioOnDisk,
      isFailNextDestroy' = nextState.failNextDestroy,
      isCrashed' = isCrashed,
      isPaused' = false,
      isRunToggled' = isRunToggled,
      isRestartToggled' = isRestartToggled,
      lastEvent' = BUMP_VERSION,
      lastStep' = stepKey,
    }
  }

  action pause: bool = all {
    not(isCrashed),
    cursor' = cursor,
    hasOutput' = hasOutput,
    isCompleted' = isCompleted,
    hasEverProduced' = hasEverProduced,
    isOutdated' = isOutdated,
    isAudioOnDisk' = isAudioOnDisk,
    isFailNextDestroy' = isFailNextDestroy,
    isCrashed' = isCrashed,
    isPaused' = true,
    isRunToggled' = isRunToggled,
    isRestartToggled' = isRestartToggled,
    lastEvent' = PAUSE,
    lastStep' = NO_STEP,
  }

  action resume: bool = all {
    not(isCrashed),
    cursor' = cursor,
    hasOutput' = hasOutput,
    isCompleted' = isCompleted,
    hasEverProduced' = hasEverProduced,
    isOutdated' = isOutdated,
    isAudioOnDisk' = isAudioOnDisk,
    isFailNextDestroy' = isFailNextDestroy,
    isCrashed' = isCrashed,
    isPaused' = false,
    isRunToggled' = isRunToggled,
    isRestartToggled' = isRestartToggled,
    lastEvent' = RESUME,
    lastStep' = NO_STEP,
  }

  /// The process dies: the recorded state stays, the pass is interrupted.
  action crash: bool = all {
    not(isCrashed),
    cursor' = cursor,
    hasOutput' = hasOutput,
    isCompleted' = isCompleted,
    hasEverProduced' = hasEverProduced,
    isOutdated' = isOutdated,
    isAudioOnDisk' = isAudioOnDisk,
    isFailNextDestroy' = isFailNextDestroy,
    isCrashed' = true,
    isPaused' = isPaused,
    isRunToggled' = isRunToggled,
    isRestartToggled' = isRestartToggled,
    lastEvent' = CRASH,
    lastStep' = NO_STEP,
  }

  action failDestroy: bool = all {
    not(isCrashed),
    not(isFailNextDestroy),
    cursor' = cursor,
    hasOutput' = hasOutput,
    isCompleted' = isCompleted,
    hasEverProduced' = hasEverProduced,
    isOutdated' = isOutdated,
    isAudioOnDisk' = isAudioOnDisk,
    isFailNextDestroy' = true,
    isCrashed' = isCrashed,
    isPaused' = isPaused,
    isRunToggled' = isRunToggled,
    isRestartToggled' = isRestartToggled,
    lastEvent' = FAIL_DESTROY,
    lastStep' = NO_STEP,
  }

  /// Every ready job, the action strong fairness is stated on.
  action runAny: bool = any {
    runJob(VAD),
    runJob(ASR),
    runJob(SUMMARY),
  }

  /// Every boot: a restart of the process or the next launch.
  action restartAny: bool = any {
    restart(VAD),
    restart(ASR),
    restart(SUMMARY),
  }

  action step: bool = any {
    runAny,
    failJob(VAD),
    failJob(ASR),
    failJob(SUMMARY),
    pause,
    resume,
    crash,
    restartAny,
    bumpVersion(VAD),
    bumpVersion(ASR),
    bumpVersion(SUMMARY),
    failDestroy,
  }

  /// R1: a result that disappeared can still be recomputed.
  val r1: bool =
    STEPS.forall(stepKey =>
      (hasEverProduced.get(stepKey) and not(hasOutput.get(stepKey)))
        implies canRecompute(hasOutput, isAudioOnDisk, stepKey))

  /// R2: the recording is never destroyed while an audio step still needs it.
  val r2: bool = isAudioOnDisk or isAudioReleasedOf(isCompleted)

  /// R4: after any crash the queue item and its persisted output agree: the
  /// cursor never passes the declared jobs, an item completes exactly when its
  /// jobs are done, and the output exists exactly when a job wrote it.
  val r4: bool = all {
    STEPS.forall(stepKey => cursor.get(stepKey) >= 0 and cursor.get(stepKey) <= NB_JOBS.get(stepKey)),
    STEPS.forall(stepKey => isCompleted.get(stepKey) == (cursor.get(stepKey) == NB_JOBS.get(stepKey))),
    STEPS.forall(stepKey => hasOutput.get(stepKey) == (cursor.get(stepKey) > 0)),
  }

  /// R1, R2 and R4: the safety invariants, true on every step.
  val safety: bool = all { r1, r2, r4 }

  val isAudioReleased: bool = isAudioReleasedOf(isCompleted)

  /// The environment the app can rely on: versions stop changing, the shred stops
  /// failing, the app keeps booting, and a ready job runs. The toggles make a
  /// stuttering state fail these obligations (a state predicate would not).
  temporal fairness: bool = all {
    eventually(always(lastEvent != BUMP_VERSION)),
    eventually(always(lastEvent != FAIL_DESTROY)),
    weakFair(restartAny, Set(isRestartToggled)),
    strongFair(runAny, Set(isRunToggled)),
  }

  /// R3: once every audio step released the recording, the shred eventually succeeds.
  temporal r3: bool = fairness implies leadsTo(isAudioReleased, not(isAudioOnDisk))
}
