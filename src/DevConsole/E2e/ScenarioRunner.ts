import { File, Paths } from 'expo-file-system';
import { Platform } from 'react-native';
import { SecureRecorder } from 'secure-recorder';
import type { Release } from 'background-execution';
import { AppLogger } from '@/Core/AppLogger';
import { BuildStamp } from '@/Core/BuildStamp';
import { Container } from '@/Core/Container';
import type { Encounter } from '@/Entity';
import type { AsrSegment } from '@/Entity/AsrSegment';
import { QueueItemStatus } from '@/Entity/QueueItemStatus';
import { SpeechTurn } from '@/Entity/SpeechTurn';
import { ModelInstallationAnnouncer } from '@/InferenceModel';
import { Whisper } from '@/InferenceModel/Asr';
import { InferenceModelRegistry } from '@/InferenceModel/InferenceModelRegistry';
import { Downloader } from '@/InferenceModel/Installation/Downloader';
import { Vad } from '@/InferenceModel/Vad';
import { PcmSampleConverter } from '@/Math';
import type { Clock, PipelineActivitySnapshot } from '@/Pipeline';
import {
    AsrDecodeJournal,
    EncounterProcessingStatus,
    BackgroundLeaseJournal,
    PipelineActivity,
    PipelineLifecycle,
    BackgroundLeaseCoordinator,
    SystemClock,
    ThermalStatus,
    WaitReason,
} from '@/Pipeline';
import { AsrSegmentRepository } from '@/Repository/AsrSegmentRepository';
import { EncounterRepository } from '@/Repository/EncounterRepository';
import { QueueItemRepository } from '@/Repository/QueueItemRepository';
import { EncounterRecorder } from '@/Service';
import { QueueState } from '@/State/QueueState';
import { Timer } from '@/Util/Timer';
import { E2eScenarioException } from '../Exception/E2eScenarioException';
import { AssertionResult } from './AssertionResult';
import { CaptureAssertion } from './CaptureAssertion';
import { E2eEncounterPurge } from './E2eEncounterPurge';
import { E2eScenario } from './E2eScenario';
import { EncoderFileHider } from './EncoderFileHider';
import { FakeDeviceStateInstaller } from './FakeDeviceStateInstaller';
import { GoldenBundle } from './GoldenBundle';
import { GoldenReference } from './GoldenReference';
import { GoldenText } from './GoldenText';
import { HumanTruth } from './HumanTruth';
import { RecordedFixture } from './RecordedFixture';
import { ScenarioResult } from './ScenarioResult';
import { ScenarioRunDirectory } from './ScenarioRunDirectory';
import { SegmentBoundsAssertion } from './SegmentBoundsAssertion';
import { SegmentText } from './SegmentText';
import { TranscriptAssertion } from './TranscriptAssertion';
import { TranscriptQualityAssertion } from './TranscriptQualityAssertion';
import { VadChunkingDiagnosis } from './VadChunkingDiagnosis';

/**
 * Runs the E2E scenarios on the real app path: a synthetic microphone plays the pushed WAV into
 * EncounterRecorder, the PipelineLifecycle processes the queue, and the persisted segments and transcripts are
 * asserted against the golden reference. Recorder and lifecycle are resolved from the container on every run,
 * because {@link FakeDeviceStateInstaller} rebuilds them.
 */
export class ScenarioRunner {
    private static readonly FIXTURE_WAV_FILE = 'podcast_extract_w03.wav';
    private static readonly GOLDEN_REFERENCE_PATH = 'e2e-reference/e2e_reference_w03.json';
    private static readonly GOLDEN_TEXT_REFERENCE_PATH = 'e2e-reference/e2e_reference_w03.text.json';
    private static readonly HUMAN_TRUTH_PATH = 'e2e-reference/e2e_reference_w03.truth.json';
    private static readonly PLAYBACK_SPEED_FAST = 10;
    private static readonly PLAYBACK_SPEED_REAL_TIME = 1;
    /** Audio duration the fixture WAV carries; the replay spreads it over FIXTURE_AUDIO_MS / playbackSpeed. */
    private static readonly FIXTURE_AUDIO_MS = 64_680;
    /** Wall-clock margin over the replay duration: the exhausted synthetic source returns 0 bytes, so the margin adds none. */
    private static readonly CAPTURE_MARGIN_MS = 2000;
    /** How long the processing runs against the hidden encoder: long enough to have reached
     * the model-unavailable wait (vad and segmenting take a few seconds after the stop). */
    private static readonly MODEL_ABSENCE_MS = 15_000;
    /** How long the scenario waits for the pipeline state (a thermal or charger wait) to
     * show up in the published activity: the replay and the processing reaching the throttle
     * take well under a minute, a timeout means the wait never happened and fails the run. */
    private static readonly WAIT_OBSERVE_TIMEOUT_MS = 120_000;
    private static readonly LOW_BATTERY_LEVEL = 0.01;
    /** Poll cadence while the scenario waits for a daemon grant flip. */
    private static readonly DAEMON_POLL_MS = 250;
    /** The grant keeps the process alive through the whole queue: the
     * background proof is the job count it finished with no visible activity. */
    private static readonly MIN_JOBS_IN_BACKGROUND = 3;

    /** Encounters this run created: the cleanup deletes them whatever the scenario outcome. */
    private createdEncounters: Encounter[] = [];
    /** The run directory of the scenario in flight: its manifest carries the created encounter uuids. */
    private runDirectory: ScenarioRunDirectory | null = null;

    public constructor(
        private readonly asrSegmentRepository: AsrSegmentRepository,
        private readonly encounterRepository: EncounterRepository,
        private readonly queueItemRepository: QueueItemRepository,
        private readonly purge: E2eEncounterPurge,
        private readonly decodeJournal: AsrDecodeJournal,
        private readonly backgroundLeaseJournal: BackgroundLeaseJournal,
        private readonly clock: Clock,
        private readonly logger: AppLogger,
    ) {}

    public async runCompleteTranscription(): Promise<ScenarioResult> {
        return this.runScenario(E2eScenario.CompleteTranscription, async (runDirectory) => {
            const golden = await this.readGolden();
            const fixture = await this.recordAndProcess(runDirectory, ScenarioRunner.PLAYBACK_SPEED_FAST);

            return [
                golden.reference.identityAssertion(),
                golden.textGolden.identityAssertion(),
                ...fixture.prefixedAssertions('complete'),
                ...(await this.assertMatchesReference('complete', golden, fixture.encounter, runDirectory)),
            ];
        });
    }

    /** A second recording starts while the first is processed: the recorder pauses the processing, stop resumes it. */
    public async runSecondRecordingDuringProcessing(): Promise<ScenarioResult> {
        return this.runScenario(E2eScenario.SecondRecordingDuringProcessing, async (runDirectory) => {
            const golden = await this.readGolden();
            let first: RecordedFixture | null = null;
            let second: RecordedFixture | null = null;

            const nbJobs = await this.countProcessedJobs(async () => {
                first = await this.recordFixture(ScenarioRunner.PLAYBACK_SPEED_FAST);
                second = await this.recordFixture(ScenarioRunner.PLAYBACK_SPEED_REAL_TIME);
                await Container.get(PipelineLifecycle).waitUntilIdle();
            });
            runDirectory.recordMetric('nb_units', nbJobs, 'count');
            const firstFixture = ScenarioRunner.requireFixture(first);
            const secondFixture = ScenarioRunner.requireFixture(second);

            return [
                golden.reference.identityAssertion(),
                golden.textGolden.identityAssertion(),
                ...firstFixture.prefixedAssertions('firstRecording'),
                ...secondFixture.prefixedAssertions('secondRecording'),
                ...(await this.assertMatchesReference('firstRecording', golden, firstFixture.encounter, runDirectory)),
                ...(await this.assertMatchesReference(
                    'secondRecording',
                    golden,
                    secondFixture.encounter,
                    runDirectory,
                )),
            ];
        });
    }

    /** The app was killed mid-processing: verifies the newest encounter the boot resumed, against the golden. */
    public async runResumedEncounterVerification(): Promise<ScenarioResult> {
        return this.runScenario(
            E2eScenario.ResumedEncounterVerification,
            async (runDirectory) => {
                const golden = await this.readGolden();
                await Container.get(PipelineLifecycle).waitUntilIdle();
                const encounter = await this.encounterRepository.findLatest();
                if (encounter == null) {
                    throw new E2eScenarioException(
                        'No encounter to verify: the store is empty',
                        'NO_RESUMED_ENCOUNTER',
                    );
                }

                return [
                    golden.reference.identityAssertion(),
                    golden.textGolden.identityAssertion(),
                    ...(await this.assertMatchesReference('resumedEncounter', golden, encounter, runDirectory)),
                ];
            },
            false,
        );
    }

    /** The encoder file is hidden during processing: the queue must wait, not fail or burn retries. */
    public async runModelUnavailable(): Promise<ScenarioResult> {
        return this.runScenario(E2eScenario.ModelUnavailable, async (runDirectory) => {
            const golden = await this.readGolden();
            const hider = new EncoderFileHider(await ScenarioRunner.getEncoderPath());
            let fixture: RecordedFixture | null = null;
            let wasHiddenDuringRun = false;

            const nbJobs = await this.countProcessedJobs(async () => {
                try {
                    await hider.hide();
                    fixture = await this.recordFixture(ScenarioRunner.PLAYBACK_SPEED_FAST);
                    wasHiddenDuringRun = await hider.isHidden();
                    // the stop woke the processing: it reaches the missing encoder here and waits on it
                    await Timer.sleep(ScenarioRunner.MODEL_ABSENCE_MS);
                } finally {
                    // the card hides the file by hand, it never goes through the installer: the
                    // notification after showing it back rides the same signal a finished
                    // install takes in production (ModelInstallationAnnouncer -> lifecycle)
                    await hider.show();
                    Container.get(ModelInstallationAnnouncer).notifyModelInstalled();
                }
                await Container.get(PipelineLifecycle).waitUntilIdle();
            });
            runDirectory.recordMetric('nb_units', nbJobs, 'count');

            const fixtureRecorded = ScenarioRunner.requireFixture(fixture);
            const processed = fixtureRecorded.encounter;
            const queueItems = await this.queueItemRepository.findByEncounter(processed.getUuid());
            const nbFailed = queueItems.filter((item) => item.getStatus() === QueueItemStatus.Failed).length;

            return [
                golden.reference.identityAssertion(),
                golden.textGolden.identityAssertion(),
                ...fixtureRecorded.prefixedAssertions('modelUnavailable'),
                ...(await this.assertMatchesReference('modelUnavailable', golden, processed, runDirectory)),
                new AssertionResult(
                    'encoderHiddenDuringRun',
                    wasHiddenDuringRun,
                    `encoder hidden while processing: ${String(wasHiddenDuringRun)}`,
                ),
                new AssertionResult(
                    'encoderRestored',
                    await ScenarioRunner.isEncoderPresent(),
                    'restored after the run',
                ),
                new AssertionResult(
                    'processingCompleted',
                    queueItems.every((item) => item.getStatus() === QueueItemStatus.Completed),
                    `statuses per item: ${queueItems.map((item) => item.getStatus()).join(', ')}`,
                ),
                new AssertionResult(
                    'noFailedQueueItems',
                    nbFailed === 0,
                    `${queueItems.length} items, ${nbFailed} failed`,
                ),
                new AssertionResult(
                    'noRetryConsumed',
                    queueItems.every((item) => item.getNbRetries() === 0),
                    `retries per item: ${queueItems.map((item) => item.getNbRetries()).join(', ') || 'none'}`,
                ),
            ];
        });
    }

    /** Simulated Severe thermal status: processing must wait for the cool-down, then complete.
     * The lift is state-driven: the scenario awaits the thermal wait in the published activity,
     * clears the simulation and awaits the resume - no blind timing. */
    public async runThermalWait(): Promise<ScenarioResult> {
        return this.runScenario(E2eScenario.ThermalWait, async (runDirectory) => {
            const golden = await this.readGolden();
            const startedAtMs = Date.now();

            return new FakeDeviceStateInstaller(this.logger).runWithFake(async (fake) => {
                fake.simulateThermalStatus(ThermalStatus.Severe);
                const processed = this.recordAndProcess(runDirectory, ScenarioRunner.PLAYBACK_SPEED_FAST);
                // the replay runs under Severe, the stop wakes the processing and the
                // throttle reaches the thermal wait: the lift fires on the published state
                await this.awaitPublishedWait(WaitReason.ThermalSevereOrWorse);
                const waitedMs = Date.now() - startedAtMs;
                fake.clearSimulation();
                await this.awaitPublishedWait(null);
                runDirectory.recordMetric('cool_down_wait_ms', waitedMs, 'ms');

                const fixture = await processed;

                return [
                    golden.reference.identityAssertion(),
                    golden.textGolden.identityAssertion(),
                    ...fixture.prefixedAssertions('thermalWait'),
                    ...(await this.assertMatchesReference('thermalWait', golden, fixture.encounter, runDirectory)),
                    new AssertionResult(
                        'coolDownWaitObserved',
                        true,
                        `processing waited ${waitedMs} ms on ${WaitReason.ThermalSevereOrWorse} before the lift`,
                    ),
                ];
            });
        });
    }

    /** Simulated low battery: processing must wait for the charger, then complete.
     * The plug-in is state-driven: the scenario awaits the battery wait in the
     * published activity, plugs the charger and awaits the resume - no blind timing. */
    public async runChargingWait(): Promise<ScenarioResult> {
        return this.runScenario(E2eScenario.ChargingWait, async (runDirectory) => {
            const golden = await this.readGolden();
            const startedAtMs = Date.now();

            return new FakeDeviceStateInstaller(this.logger).runWithFake(async (fake) => {
                // the bench's virtual charger is always plugged: the fake unplugs it,
                // otherwise the charging readings grant Full and the battery hold
                // can never publish - the wait below would time out
                fake.simulateBatteryLevel(ScenarioRunner.LOW_BATTERY_LEVEL);
                fake.simulateChargerUnplugged();
                const processed = this.recordAndProcess(runDirectory, ScenarioRunner.PLAYBACK_SPEED_FAST);
                // the replay runs on an empty battery, the stop wakes the processing and
                // the throttle reaches the battery wait: the charger fires on the published state
                await this.awaitPublishedWait(WaitReason.BatteryLow);
                const waitedMs = Date.now() - startedAtMs;
                fake.simulateChargerPlugged();
                await this.awaitPublishedWait(null);
                runDirectory.recordMetric('charger_wait_ms', waitedMs, 'ms');

                const fixture = await processed;

                return [
                    golden.reference.identityAssertion(),
                    golden.textGolden.identityAssertion(),
                    ...fixture.prefixedAssertions('chargingWait'),
                    ...(await this.assertMatchesReference('chargingWait', golden, fixture.encounter, runDirectory)),
                    new AssertionResult(
                        'chargerWaitObserved',
                        true,
                        `processing waited ${waitedMs} ms on ${WaitReason.BatteryLow} before the charger`,
                    ),
                ];
            });
        });
    }

    /** The session ended and the flow backgrounded the app itself (home key:
     * never a private Apple API): the grant holds the process, the
     * processing empties the queue with no visible activity, then the flow
     * re-fronts the app and this scenario writes the verdict. */
    public async runBackgroundDaemon(): Promise<ScenarioResult> {
        return this.runScenario(E2eScenario.BackgroundDaemon, async (runDirectory) => {
            const golden = await this.readGolden();
            const lifecycle = Container.get(PipelineLifecycle);
            const feed = Container.get(BackgroundLeaseCoordinator);
            let sawGrantOpened = false;
            let sawGrantClosed = false;
            let lastRelease: Release | null = null;
            let nbJobsInBackground = 0;
            const unsubscribers = [
                feed.onLeaseOpened(() => {
                    sawGrantOpened = true;
                }),
                feed.onLeaseClosing((release) => {
                    sawGrantClosed = true;
                    lastRelease = release;
                }),
                lifecycle.onProcessingFinished((nbJobs) => {
                    // the jobs finished since the grant opened count for the
                    // background proof, the finalizing tail included: the release
                    // lands between the last job's write and the pass end, so
                    // gating on the open flip would drop the pass's own jobs.
                    // The system (agent-device, dumpsys) holds the app-state
                    // truth, the scenario never reads it
                    if (sawGrantOpened) {
                        nbJobsInBackground += nbJobs;
                    }
                }),
            ];
            const grantClosedDetail = (): string => {
                if (!sawGrantClosed || lastRelease == null) {
                    return 'still open';
                }

                return `the grant closed once the queue was out of work (cause ${lastRelease.cause}, reason ${lastRelease.reason})`;
            };
            try {
                const fixture = await this.recordFixture(ScenarioRunner.PLAYBACK_SPEED_FAST);
                await this.waitForDaemonFlip('the grant to open', () => sawGrantOpened);
                // the flow backgrounds the app here (home key): the system
                // holds the background truth, the scenario reads nothing of it
                await lifecycle.waitUntilIdle();
                await this.waitForDaemonFlip('the grant to close', () => sawGrantClosed);
                const queueState = Container.get(QueueState);
                await this.waitForDaemonFlip(
                    'the queue to run out of work',
                    () => queueState.snapshot$.get().getNbQueuedEncounters() === 0,
                );
                const reference = await this.assertMatchesReference(
                    'backgroundDaemon',
                    golden,
                    fixture.encounter,
                    runDirectory,
                );
                await lifecycle.waitUntilIdle();
                runDirectory.recordMetric('nb_units_in_background', nbJobsInBackground, 'count');

                return [
                    golden.reference.identityAssertion(),
                    golden.textGolden.identityAssertion(),
                    ...fixture.prefixedAssertions('backgroundDaemon'),
                    ...reference,
                    new AssertionResult(
                        'daemonGrantOpened',
                        sawGrantOpened,
                        sawGrantOpened ? 'the grant opened at the session end' : 'never opened',
                    ),
                    new AssertionResult(
                        'daemonJobsInBackground',
                        nbJobsInBackground >= ScenarioRunner.MIN_JOBS_IN_BACKGROUND,
                        `${nbJobsInBackground} jobs finished while the app was backgrounded`,
                    ),
                    new AssertionResult('daemonGrantClosed', sawGrantClosed, grantClosedDetail()),
                ];
            } finally {
                for (const unsubscribe of unsubscribers) {
                    unsubscribe();
                }
            }
        });
    }

    /** Cuts the fixture PCM through the production stack twice - one continuous chunk vs decrypted-size chunks;
     * identical bounds prove the golden-reference segmentation does not depend on chunk boundaries. */
    public async runVadChunkingDiagnosis(): Promise<ScenarioResult> {
        return this.runScenario(E2eScenario.VadChunkingDiagnosis, async (runDirectory) => {
            const vad = await Container.get(InferenceModelRegistry).getModel<Vad>(Vad.CAPABILITY);
            const fixturePcm = await CaptureAssertion.readFixturePcm(
                ScenarioRunner.getDocumentsPath(ScenarioRunner.FIXTURE_WAV_FILE),
            );
            const diagnosis = new VadChunkingDiagnosis(Container.get(PcmSampleConverter));
            const continuous = await diagnosis.cutWithOneChunk(vad, fixturePcm);
            const chunked = await diagnosis.cutWithDecryptedChunks(vad, fixturePcm);
            runDirectory.recordMetric('nb_phrases_continuous', continuous.length, 'count');
            runDirectory.recordMetric('nb_phrases_chunked', chunked.length, 'count');

            return diagnosis.evaluate(continuous, chunked);
        });
    }

    /** Opens the run directory, purges the leftovers of earlier runs, runs the scenario body and writes
     * metrics.jsonl and verdict.json. The encounters the body created are deleted in the cleanup, whatever
     * the outcome; a run killed mid-flight skips it and its leftovers are caught by the next purge. */
    private async runScenario(
        scenario: E2eScenario,
        body: (runDirectory: ScenarioRunDirectory) => Promise<AssertionResult[]>,
        purgeLeftoversBefore = true,
    ): Promise<ScenarioResult> {
        const runDirectory = new ScenarioRunDirectory();
        const runDirectoryPath = await runDirectory.open(scenario);
        this.runDirectory = runDirectory;
        const startedAtMs = Date.now();
        try {
            if (purgeLeftoversBefore) {
                await this.purge.purgeLeftovers();
            }
            const result = new ScenarioResult(
                scenario,
                // Identity of the code under test: CheckBundleStamp fails a run whose verdicts carry an older commit.
                [new AssertionResult('buildStamp', true, BuildStamp.COMMIT), ...(await body(runDirectory))],
                runDirectoryPath,
            );
            runDirectory.recordMetric('scenario_wall_ms', Date.now() - startedAtMs, 'ms');
            this.writeDecodeMetrics(runDirectory);
            this.writeBackgroundLeaseMetrics(runDirectory);
            await runDirectory.close(result);
            this.logger.info('[ScenarioRunner] scenario done', {
                scenario,
                isPassed: result.isPassed(),
                runDirectoryPath,
            });

            return result;
        } finally {
            await this.purgeRunEncounters();
            this.runDirectory = null;
        }
    }

    /** Deletes the encounters this run created and forgets them from its manifest; a purge
     * failure is logged and never masks the run. */
    private async purgeRunEncounters(): Promise<void> {
        const created = this.createdEncounters;
        this.createdEncounters = [];
        for (const encounter of created) {
            try {
                await this.purge.purgeEncounter(encounter);
                await this.runDirectory?.forgetEncounter(encounter.getUuid());
            } catch (error: unknown) {
                this.logger.error('[ScenarioRunner] encounter purge failed', {
                    encounterUuid: encounter.getUuid(),
                    message: error instanceof Error ? error.message : String(error),
                });
            }
        }
    }

    /** Persists the ASR decoding counters the pipeline produced for this run:
     * the cap/loop/truncation evidence a transcript diagnosis needs. */
    private writeDecodeMetrics(runDirectory: ScenarioRunDirectory): void {
        const platform = Platform.OS;
        for (const report of this.decodeJournal.clearReports()) {
            const labels = { segment: report.segmentIndex, platform, model: report.modelName };
            runDirectory.recordMetric('segment_nb_steps', report.nbDecodeSteps, 'count', labels);
            runDirectory.recordMetric('segment_nb_tokens', report.nbGeneratedTokens, 'count', labels);
            runDirectory.recordMetric('segment_is_truncated', report.isTruncated ? 1 : 0, 'count', labels);
            runDirectory.recordMetric('segment_nb_loop_breaks', report.nbLoopBreaks, 'count', labels);
            if (report.runtimeThreadCount != null) {
                runDirectory.recordMetric('runtime_nb_threads', report.runtimeThreadCount, 'count', {
                    platform,
                    model: report.modelName,
                });
            }
        }
    }

    /** Persists the granted background-processing periods the lifecycle
     * closed during this run: the open and close events (timestamps, source,
     * exact release cause) plus the duration and the jobs finished inside
     * each. */
    private writeBackgroundLeaseMetrics(runDirectory: ScenarioRunDirectory): void {
        const platform = Platform.OS;
        for (const report of this.backgroundLeaseJournal.clearReports()) {
            runDirectory.recordMetric('background_grant_opened', report.openedAtMs, 'ms', { platform, source: report.source });
            runDirectory.recordMetric('background_grant_closed', report.closedAtMs, 'ms', {
                platform,
                source: report.source,
                cause: report.release.cause,
                reason: report.release.reason,
            });
            const labels = { platform, source: report.source };
            runDirectory.recordMetric('background_grant_ms', report.durationMs, 'ms', labels);
            runDirectory.recordMetric('background_grant_units', report.nbJobs, 'count', labels);
        }
    }

    /** Records the fixture, waits until the queue is processed, and records the processed job count. */
    private async recordAndProcess(
        runDirectory: ScenarioRunDirectory,
        playbackSpeed: number,
    ): Promise<RecordedFixture> {
        let fixture: RecordedFixture | null = null;
        const nbJobs = await this.countProcessedJobs(async () => {
            fixture = await this.recordFixture(playbackSpeed);
            await Container.get(PipelineLifecycle).waitUntilIdle();
        });
        runDirectory.recordMetric('nb_units', nbJobs, 'count');

        return ScenarioRunner.requireFixture(fixture);
    }

    /** Plays the fixture WAV through the synthetic microphone into a real recording session. */
    private async recordFixture(playbackSpeed: number): Promise<RecordedFixture> {
        await SecureRecorder.installSyntheticMicrophone(
            ScenarioRunner.getDocumentsPath(ScenarioRunner.FIXTURE_WAV_FILE),
            playbackSpeed,
        );
        const recorder = Container.get(EncounterRecorder);
        try {
            const encounterUuid = await recorder.start();
            await this.runDirectory?.recordEncounter(encounterUuid);
            await Timer.sleep(ScenarioRunner.captureWallMs(playbackSpeed));
            await recorder.stop();
            const encounter = await this.encounterRepository.findOne({ uuid: encounterUuid });
            if (encounter == null) {
                throw new E2eScenarioException(
                    `The recording persisted no encounter (${encounterUuid})`,
                    'ENCOUNTER_NOT_PERSISTED',
                );
            }
            this.createdEncounters.push(encounter);

            return new RecordedFixture(encounter, await this.assertCaptureMatchesFixture(encounter));
        } finally {
            await SecureRecorder.uninstallSyntheticMicrophone();
        }
    }

    /** Wall time the replay needs at this speed, plus a margin: the exhausted synthetic source returns 0 bytes. */
    private static captureWallMs(playbackSpeed: number): number {
        return ScenarioRunner.FIXTURE_AUDIO_MS / playbackSpeed + ScenarioRunner.CAPTURE_MARGIN_MS;
    }

    /** The decrypted capture must equal the fixture WAV data channel exactly: size and SHA-256. */
    private async assertCaptureMatchesFixture(encounter: Encounter): Promise<AssertionResult[]> {
        const wavPath = ScenarioRunner.getDocumentsPath(ScenarioRunner.FIXTURE_WAV_FILE);
        const expectedPcm = await CaptureAssertion.readFixturePcm(wavPath);
        const capturedChunks = await CaptureAssertion.decryptRecordings(encounter.getEncryptedAudioPaths());

        return new CaptureAssertion(expectedPcm, capturedChunks).evaluate();
    }

    private async countProcessedJobs(action: () => Promise<void>): Promise<number> {
        let nbJobs = 0;
        const unsubscribe = Container.get(PipelineLifecycle).onProcessingFinished((nbProcessedJobs) => {
            nbJobs += nbProcessedJobs;
        });
        try {
            await action();
        } finally {
            unsubscribe();
        }

        return nbJobs;
    }

    /** Segment bounds, transcripts, quality guard, queue status and the home counter of one encounter, prefixed with `label`. */
    private async assertMatchesReference(
        label: string,
        golden: GoldenBundle,
        encounter: Encounter,
        runDirectory: ScenarioRunDirectory,
    ): Promise<AssertionResult[]> {
        const segments = await this.asrSegmentRepository.findByEncounter(encounter.getUuid());
        const transcription = await this.encounterRepository.findTranscription(encounter);
        const speechTurns = transcription?.getSpeechTurns() ?? [];
        const segmentTexts = ScenarioRunner.getSegmentTexts(speechTurns, segments);
        const queueItems = await this.queueItemRepository.findByEncounter(encounter.getUuid());
        const processingStatus = EncounterProcessingStatus.fromQueueItems(queueItems);
        const nbWaitingEncounters = Container.get(QueueState).snapshot$.get().getNbQueuedEncounters();
        const quality = new TranscriptQualityAssertion(golden.truth.truthTexts, segmentTexts);
        runDirectory.recordMetric('transcript_wer', quality.getTotalWer().getPercent(), 'percent', {
            platform: Platform.OS,
        });

        return [
            new AssertionResult('encounter', true, encounter.getUuid()),
            ...new SegmentBoundsAssertion(golden.reference.expectedBounds, segments).evaluate(),
            ...new TranscriptAssertion(golden.textGolden.expectedTexts, segmentTexts).evaluate(),
            quality.evaluate(),
            new AssertionResult('transcriptFull', true, SegmentText.getFullTranscriptOf(segmentTexts)),
            new AssertionResult(
                'speakerAttribution',
                ScenarioRunner.isFullyAttributed(speechTurns),
                ScenarioRunner.getSpeakerLabelCountsOf(speechTurns),
            ),
            new AssertionResult(
                'queueTranscribed',
                processingStatus.isTranscribed,
                `queue status: ${processingStatus.kind}`,
            ),
            new AssertionResult(
                'noWaitingEncounterOnHome',
                nbWaitingEncounters === 0,
                `nbWaitingEncounters: ${nbWaitingEncounters}`,
            ),
        ].map((assertion) => assertion.withNamePrefix(label));
    }

    private async readGolden(): Promise<GoldenBundle> {
        return new GoldenBundle(
            await GoldenReference.read(ScenarioRunner.getDocumentsPath(ScenarioRunner.GOLDEN_REFERENCE_PATH)),
            await GoldenText.read(ScenarioRunner.getDocumentsPath(ScenarioRunner.GOLDEN_TEXT_REFERENCE_PATH)),
            await HumanTruth.read(ScenarioRunner.getDocumentsPath(ScenarioRunner.HUMAN_TRUTH_PATH)),
        );
    }

    /** Every turn must carry a speaker: an unattributed turn means the diarization
     * pass did not attribute (no enrolled therapist, or a failed attribution job). */
    private static isFullyAttributed(turns: readonly SpeechTurn[]): boolean {
        return turns.length > 0 && turns.every((turn) => turn.speakerLabel !== SpeechTurn.UNATTRIBUTED_SPEAKER_LABEL);
    }

    /** The distinct speaker labels of the transcript with their turn counts, in first-seen order. */
    private static getSpeakerLabelCountsOf(turns: readonly SpeechTurn[]): string {
        const nbTurnsPerLabel = new Map<string, number>();
        for (const turn of turns) {
            nbTurnsPerLabel.set(turn.speakerLabel, (nbTurnsPerLabel.get(turn.speakerLabel) ?? 0) + 1);
        }

        return [...nbTurnsPerLabel.entries()].map(([label, nbTurns]) => `${label}: ${nbTurns}`).join(', ');
    }

    /** Joins the speech turns of each segment in speaking order, numbered from 1 like the golden reference. */
    private static getSegmentTexts(turns: readonly SpeechTurn[], segments: readonly AsrSegment[]): SegmentText[] {
        return [...segments]
            .sort((left, right) => left.getSegmentIndex() - right.getSegmentIndex())
            .map((segment) => {
                const text = turns
                    .filter((turn) => turn.segmentIndex === segment.getSegmentIndex())
                    .sort((left, right) => left.startTime - right.startTime)
                    .map((turn) => turn.text)
                    .join(' ');

                return new SegmentText(segment.getSegmentIndex() + 1, text);
            });
    }

    private static requireFixture(fixture: RecordedFixture | null): RecordedFixture {
        if (fixture == null) {
            throw new E2eScenarioException('The scenario recorded no fixture', 'RECORDING_NOT_PERSISTED');
        }

        return fixture;
    }

    private static async isEncoderPresent(): Promise<boolean> {
        const encoder = new File(`file://${await ScenarioRunner.getEncoderPath()}`);

        return encoder.exists;
    }

    /** The installed encoder artifact the loader reads: hiding it is what the
     * production absence path sees (the pushed Documents files are dev-only). */
    private static async getEncoderPath(): Promise<string> {
        const artifact = await Container.get(Downloader).getArtifact(Whisper.CAPABILITY, 'encoder');

        return artifact.getUri().replace(/^file:\/\//, '');
    }

    private static getDocumentsPath(relativePath: string): string {
        return `${Paths.document.uri.replace('file://', '')}${relativePath}`;
    }

    /** Resolves once the published activity carries the given wait reason, or no wait at
     * all when null (the resume): the scenario reacts to the pipeline's state instead of a
     * blind timer. Throws once the state never shows up inside the observation segment. */
    private async awaitPublishedWait(reason: WaitReason | null): Promise<void> {
        const activity = Container.get(PipelineActivity);
        if (ScenarioRunner.isWaitPublished(activity.getSnapshot(), reason)) {
            return;
        }

        let unsubscribe: (() => void) | null = null;
        const timeout = Timer.sleep(ScenarioRunner.WAIT_OBSERVE_TIMEOUT_MS).then(() => {
            if (unsubscribe != null) {
                unsubscribe();
            }
            throw new E2eScenarioException(
                `The pipeline never published the expected wait (${reason ?? 'no wait'}) within ${ScenarioRunner.WAIT_OBSERVE_TIMEOUT_MS} ms`,
                'WAIT_NOT_PUBLISHED',
            );
        });

        await new Promise<void>((resolve, reject) => {
            unsubscribe = activity.subscribe((snapshot) => {
                if (!ScenarioRunner.isWaitPublished(snapshot, reason)) {
                    return;
                }
                unsubscribe?.();
                resolve();
            });
            timeout.catch(reject);
        });
    }

    private static isWaitPublished(snapshot: PipelineActivitySnapshot, reason: WaitReason | null): boolean {
        return reason == null ? snapshot.wait === null : snapshot.wait?.reason === reason;
    }

    /** Resolves once the daemon flip holds (polled booleans, not an event
     * race): throws once the observation segment passes without it. */
    private async waitForDaemonFlip(label: string, isMet: () => boolean): Promise<void> {
        const deadlineMs = Date.now() + ScenarioRunner.WAIT_OBSERVE_TIMEOUT_MS;
        while (!isMet()) {
            if (Date.now() > deadlineMs) {
                throw new E2eScenarioException(`The daemon never flipped: ${label}`, 'DAEMON_FLIP_TIMEOUT');
            }
            // the poll sleeps through the Clock: whether the JS timer fires
            // inside a granted background segment is measured, not assumed
            await this.clock.sleep(ScenarioRunner.DAEMON_POLL_MS);
        }
    }
}

Container.register(
    ScenarioRunner,
    () =>
        new ScenarioRunner(
            Container.get(AsrSegmentRepository),
            Container.get(EncounterRepository),
            Container.get(QueueItemRepository),
            Container.get(E2eEncounterPurge),
            Container.get(AsrDecodeJournal),
            Container.get(BackgroundLeaseJournal),
            Container.get(SystemClock),
            Container.get(AppLogger),
        ),
);
