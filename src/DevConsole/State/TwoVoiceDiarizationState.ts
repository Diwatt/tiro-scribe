import { observable } from '@legendapp/state';
import { Paths } from 'expo-file-system';
import { SecureRecorder } from 'secure-recorder';
import { AppLogger } from '@/Core/AppLogger';
import { Container } from '@/Core/Container';
import type { Encounter } from '@/Entity/Encounter';
import { SpeechTurn } from '@/Entity/SpeechTurn';
import { StepKey } from '@/Entity/StepKey';
import { PipelineActivity, PipelineLifecycle } from '@/Pipeline';
import { EncounterDiarizer } from '@/Pipeline/Diarize/EncounterDiarizer';
import { EncounterRepository } from '@/Repository';
import { EncounterScreenDisplay } from '@/Screen/Display/EncounterScreenDisplay';
import { EncounterRecorder, TherapistEnrollment } from '@/Service';
import { Timer } from '@/Util/Timer';
import { BenchMetricsWriter } from '../Benchmark/BenchMetricsWriter';
import { BenchCheckSnapshot } from '../Data/BenchCheckSnapshot';
import { SmokeCheck, SmokeCheckId, SmokeCheckStatus } from '../Data/SmokeCheck';
import { TimeRange } from '../Data/TimeRange';
import { CaptureAssertion } from '../E2e/CaptureAssertion';
import { BenchmarkException } from '../Exception/BenchmarkException';
import { TherapistSeeder } from '../Seed/TherapistSeeder';
import { TherapistEnrollmentState } from './TherapistEnrollmentState';

/**
 * TwoVoiceDiarizationState - the DevConsole bench of the real two-voice
 * dialogue fixture (podcast_16k.wav: ten minutes of French dialog in a
 * deliberately average room): seeds the therapist from a known solo range,
 * replays the dialogue through the synthetic microphone into a real recording,
 * runs the whole pipeline and reports the attribution facts (speaker split,
 * uncertain turns, attribution wall time). No per-turn ground truth exists for
 * the fixture: the accuracy verdict is a physical iPad session (M4 L167), the
 * distributions themselves come from SpeakerCalibrationState.
 */
export class TwoVoiceDiarizationState {
    public static readonly PLAYBACK_SPEED = 10;
    /** Wall-clock margin over the replay duration: the exhausted synthetic source returns 0 bytes. */
    public static readonly CAPTURE_MARGIN_MS = 2000;
    public static readonly DEFAULT_WAV_FILE_NAME = 'podcast_16k.wav';

    public readonly state$ = observable(new BenchCheckSnapshot(TwoVoiceDiarizationState.createPendingChecks()));
    public readonly enrollmentStartMs = observable('0');
    public readonly enrollmentEndMs = observable('0');

    private latestAttributionWallMs = 0;

    public constructor(
        private readonly logger: AppLogger,
        private readonly encounterRecorder: EncounterRecorder,
        private readonly pipelineLifecycle: PipelineLifecycle,
        private readonly pipelineActivity: PipelineActivity,
        private readonly therapistSeeder: TherapistSeeder,
        private readonly therapistEnrollment: TherapistEnrollment,
        private readonly encounterRepository: EncounterRepository,
    ) {}

    public isLoading(): boolean {
        return this.state$.isLoading.get();
    }

    public setEnrollmentStartMs(input: string): void {
        this.enrollmentStartMs.set(input);
    }

    public setEnrollmentEndMs(input: string): void {
        this.enrollmentEndMs.set(input);
    }

    public isFormValid(): boolean {
        const startMs = Number.parseInt(this.enrollmentStartMs.get(), 10);
        const endMs = Number.parseInt(this.enrollmentEndMs.get(), 10);

        return Number.isFinite(startMs) && Number.isFinite(endMs) && startMs >= 0 && endMs > startMs;
    }

    /** @throws {BenchmarkException} When a bench step fails, after reporting it in the state. */
    public async runWithFormValues(): Promise<void> {
        if (!this.isFormValid()) {
            throw new BenchmarkException('The enrollment range is invalid: start must be before end', 'INVALID_RANGE');
        }
        await this.run(
            TwoVoiceDiarizationState.getDocumentsPath(TwoVoiceDiarizationState.DEFAULT_WAV_FILE_NAME),
            new TimeRange(
                Number.parseInt(this.enrollmentStartMs.get(), 10),
                Number.parseInt(this.enrollmentEndMs.get(), 10),
            ),
        );
    }

    public async run(wavPath: string, enrollmentRange: TimeRange): Promise<void> {
        this.state$.set(new BenchCheckSnapshot(TwoVoiceDiarizationState.createPendingChecks(), true));

        try {
            await this.seedTherapist(wavPath, enrollmentRange);
            const encounter = await this.recordDialogue(wavPath);
            await this.reportAttribution(encounter, wavPath);
        } catch (error: unknown) {
            const message = error instanceof Error ? error.message : String(error);
            this.state$.error.set(message);
            this.logger.error('[TwoVoiceDiarizationState] failed', { message });
            throw error;
        } finally {
            this.state$.isLoading.set(false);
        }
    }

    /** The attribution facts of a transcript: the speaker split, the turns
     * below the display threshold and the ones left unattributed. Static for
     * the tests. */
    public static summarizeTurns(turns: readonly SpeechTurn[]): TwoVoiceAttributionSummary {
        let nbTherapistTurns = 0;
        let nbPatientTurns = 0;
        let nbUnattributedTurns = 0;
        let nbUncertainTurns = 0;
        for (const turn of turns) {
            if (turn.speakerLabel === SpeechTurn.THERAPIST_SPEAKER_LABEL) {
                nbTherapistTurns += 1;
            } else if (turn.speakerLabel === EncounterDiarizer.PATIENT) {
                nbPatientTurns += 1;
            } else {
                nbUnattributedTurns += 1;
            }
            if (
                turn.speakerConfidence !== null &&
                turn.speakerConfidence < EncounterScreenDisplay.UNCERTAIN_SPEAKER_BELOW
            ) {
                nbUncertainTurns += 1;
            }
        }

        return new TwoVoiceAttributionSummary(
            turns.length,
            nbTherapistTurns,
            nbPatientTurns,
            nbUnattributedTurns,
            nbUncertainTurns,
        );
    }

    private async seedTherapist(wavPath: string, enrollmentRange: TimeRange): Promise<void> {
        this.markRunning(SmokeCheckId.DiarizationEnrollment);
        const therapist = await this.therapistSeeder.seedFromRecording(
            wavPath,
            enrollmentRange,
            TherapistEnrollmentState.DEV_ACCOUNT,
        );
        const reference = await this.therapistEnrollment.findVoiceReference();
        if (reference === null) {
            throw new BenchmarkException('The seeded therapist resolved no voice reference', 'NO_VOICE_REFERENCE');
        }
        this.markPassed(
            SmokeCheckId.DiarizationEnrollment,
            `therapist ${therapist.getUuid()} seeded from ${enrollmentRange.startMs}-${enrollmentRange.endMs} ms`,
        );
    }

    private async recordDialogue(wavPath: string): Promise<Encounter> {
        const attributionUnsubscribe = this.trackAttributionJob();
        let encounter: Encounter;
        try {
            encounter = await this.captureReplay(wavPath);
        } finally {
            attributionUnsubscribe();
        }

        return encounter;
    }

    private async captureReplay(wavPath: string): Promise<Encounter> {
        this.markRunning(SmokeCheckId.DiarizationCapture);
        // a capture never competes with a backfill: the pipeline drains first,
        // otherwise a running job saturates the JS thread and the replay timer
        // never fires
        await this.pipelineLifecycle.waitUntilIdle();
        const audioDurationMs = await this.readAudioDurationMs(wavPath);
        const replayMs = audioDurationMs / TwoVoiceDiarizationState.PLAYBACK_SPEED;
        await SecureRecorder.installSyntheticMicrophone(wavPath, TwoVoiceDiarizationState.PLAYBACK_SPEED);
        try {
            const encounterUuid = await this.encounterRecorder.start();
            await Timer.sleep(replayMs + TwoVoiceDiarizationState.CAPTURE_MARGIN_MS);
            await this.encounterRecorder.stop();
            await this.pipelineLifecycle.waitUntilIdle();
            const encounter = await this.encounterRepository.findOne({ uuid: encounterUuid });
            if (encounter == null) {
                throw new BenchmarkException(`The recording persisted no encounter (${encounterUuid})`, 'NO_ENCOUNTER');
            }
            await this.assertCapture(wavPath, encounter);
            this.markPassed(
                SmokeCheckId.DiarizationCapture,
                `encounter ${encounterUuid} captured ${(audioDurationMs / 1000).toFixed(0)} s of dialogue (x${TwoVoiceDiarizationState.PLAYBACK_SPEED})`,
            );

            return encounter;
        } finally {
            await SecureRecorder.uninstallSyntheticMicrophone();
        }
    }

    private async readAudioDurationMs(wavPath: string): Promise<number> {
        const pcm = await CaptureAssertion.readFixturePcm(wavPath);

        return (pcm.length / 16) * 1000;
    }

    private async assertCapture(wavPath: string, encounter: Encounter): Promise<void> {
        const expectedPcm = await CaptureAssertion.readFixturePcm(wavPath);
        const capturedChunks = await CaptureAssertion.decryptRecordings(encounter.getEncryptedAudioPaths());
        const failed = new CaptureAssertion(expectedPcm, capturedChunks)
            .evaluate()
            .filter((assertion) => !assertion.isPassed);
        if (failed.length > 0) {
            const details = failed.map((assertion) => assertion.detail).join('; ');
            throw new BenchmarkException(`The capture diverged from the fixture: ${details}`, 'CAPTURE_DIVERGED');
        }
    }

    private async reportAttribution(encounter: Encounter, wavPath: string): Promise<void> {
        this.markRunning(SmokeCheckId.DiarizationAttribution);
        const transcription = await this.encounterRepository.findTranscriptionOf(encounter);
        if (transcription == null) {
            throw new BenchmarkException('The pipeline left no transcription on the encounter', 'NO_TRANSCRIPTION');
        }
        const summary = TwoVoiceDiarizationState.summarizeTurns(transcription.getSpeechTurns());
        this.writeMetrics(summary, wavPath);
        const report = `${summary.nbTherapistTurns} therapist / ${summary.nbPatientTurns} patient turns, ${summary.nbUncertainTurns} uncertain, attribution ${this.latestAttributionWallMs} ms`;
        if (summary.nbTurns === 0 || summary.nbUnattributedTurns > 0) {
            this.markFailed(SmokeCheckId.DiarizationAttribution, report, 'unattributed turns remain on the transcript');
            return;
        }
        this.markPassed(SmokeCheckId.DiarizationAttribution, report);
    }

    /** Dates the speaker-attribution job from the published activity: the
     * wall time from the first claim of the job to its last update. */
    private trackAttributionJob(): () => void {
        let jobStartedAtMs = 0;
        return this.pipelineActivity.subscribe((snapshot) => {
            const job = snapshot.currentJob;
            if (job?.step !== StepKey.SpeakerAttribution) {
                return;
            }
            if (jobStartedAtMs === 0) {
                jobStartedAtMs = Date.now();
            }
            this.latestAttributionWallMs = Date.now() - jobStartedAtMs;
        });
    }

    private writeMetrics(summary: TwoVoiceAttributionSummary, wavPath: string): void {
        const writer = new BenchMetricsWriter(
            `diarization-2voices-${Date.now()}`,
            TwoVoiceDiarizationState.getDocumentsPath('bench/diarization-2voices-metrics.jsonl'),
        );
        writer.record('nb_turns', summary.nbTurns, 'count', { wavPath });
        writer.record('nb_therapist_turns', summary.nbTherapistTurns, 'count', { wavPath });
        writer.record('nb_patient_turns', summary.nbPatientTurns, 'count', { wavPath });
        writer.record('nb_uncertain_turns', summary.nbUncertainTurns, 'count', { wavPath });
        writer.record('attribution_wall_ms', this.latestAttributionWallMs, 'ms', { wavPath });
        void writer.flush();
    }

    private markRunning(checkId: SmokeCheckId): void {
        this.updateCheck(checkId, SmokeCheckStatus.Running, '', null);
    }

    private markPassed(checkId: SmokeCheckId, summary: string): void {
        this.updateCheck(checkId, SmokeCheckStatus.Passed, summary, null);
    }

    private markFailed(checkId: SmokeCheckId, summary: string, failureReason: string): void {
        this.updateCheck(checkId, SmokeCheckStatus.Failed, summary, failureReason);
    }

    /** @throws {BenchmarkException} When the check is not in the state. */
    private updateCheck(
        checkId: SmokeCheckId,
        status: SmokeCheckStatus,
        summary: string,
        failureReason: string | null,
    ): void {
        const checks = this.state$.checks.get();
        if (!checks.some((check) => check.id === checkId)) {
            throw new BenchmarkException(`Smoke check ${checkId} is missing from the state`, 'CHECK_MISSING');
        }
        this.state$.checks.set(
            checks.map((check) => (check.id === checkId ? check.withStatus(status, summary, failureReason) : check)),
        );
    }

    private static createPendingChecks(): SmokeCheck[] {
        return [
            SmokeCheck.create(SmokeCheckId.DiarizationEnrollment, 'therapist seeded from the solo range'),
            SmokeCheck.create(SmokeCheckId.DiarizationCapture, 'dialogue replayed through the synthetic microphone'),
            SmokeCheck.create(SmokeCheckId.DiarizationAttribution, 'speaker attribution reported on the transcript'),
        ];
    }

    private static getDocumentsPath(relativePath: string): string {
        return `${Paths.document.uri.replace('file://', '')}${relativePath}`;
    }
}

/** The attribution facts of one transcript against the display threshold. */
export class TwoVoiceAttributionSummary {
    public constructor(
        public readonly nbTurns: number,
        public readonly nbTherapistTurns: number,
        public readonly nbPatientTurns: number,
        public readonly nbUnattributedTurns: number,
        public readonly nbUncertainTurns: number,
    ) {}
}

Container.register(
    TwoVoiceDiarizationState,
    () =>
        new TwoVoiceDiarizationState(
            Container.get(AppLogger),
            Container.get(EncounterRecorder),
            Container.get(PipelineLifecycle),
            Container.get(PipelineActivity),
            Container.get(TherapistSeeder),
            Container.get(TherapistEnrollment),
            Container.get(EncounterRepository),
        ),
);
