import { observable } from '@legendapp/state';
import dayjs, { type Dayjs } from 'dayjs';
import { Paths } from 'expo-file-system';
import { SecureRecorder } from 'secure-recorder';
import { AppLogger } from '@/Core/AppLogger';
import { Container } from '@/Core/Container';
import type { Encounter } from '@/Entity/Encounter';
import { SpeechTurn } from '@/Entity/SpeechTurn';
import { StepKey } from '@/Entity/Value/StepKey';
import { Biocode, SpeakerVector, SpeakerVectorExtractor } from '@/InferenceModel/SpeakerRecognition';
import { PipelineActivity, PipelineLifecycle } from '@/Pipeline';
import { DiarizationCalibration } from '@/Pipeline/Diarize/Value/DiarizationCalibration';
import { VoiceLabel } from '@/Pipeline/Diarize/Value/VoiceLabel';
import { EncounterRepository } from '@/Repository';
import { EncounterRecorder, TherapistVoiceReferenceLoader } from '@/Service';
import { EncounterTranscriptFormatter } from '@/ViewModel/Encounter/Sheet/EncounterTranscriptFormatter';
import { BenchMetricsWriter } from '../Benchmark/BenchMetricsWriter';
import { CaptureAssertion } from '../E2e/CaptureAssertion';
import { E2eEncounterPurge } from '../E2e/E2eEncounterPurge';
import { ScenarioRunDirectory } from '../E2e/ScenarioRunDirectory';
import { BenchmarkException } from '../Exception/BenchmarkException';
import { AudioFileDecoder } from '../Ingest/AudioFileDecoder';
import { EnrollmentRecording } from '../Seed/EnrollmentRecording';
import { TherapistSeeder } from '../Seed/TherapistSeeder';
import { BenchCheckReading } from '../Value/BenchCheckReading';
import { SimilarityCell } from '../Value/SimilarityCell';
import { SmokeCheck, SmokeCheckId, SmokeCheckStatus } from '../Value/SmokeCheck';
import { SpeakerLineSimilarity } from '../Value/SpeakerLineSimilarity';
import { TimeRange } from '../Value/TimeRange';
import { TherapistEnrollmentState } from './TherapistEnrollmentState';
import { ErrorMessage } from '@/Exception';

/**
 * TwoVoiceDiarizationState - the DevConsole bench of the real two-voice
 * dialogue fixture (podcast_16k.wav: ten minutes of French dialog in a
 * deliberately average room): seeds the therapist from the whole enrollment
 * file(s) - a close capture, optionally completed by a far one, the real
 * onboarding captures being the default close source - or reuses the enrolled
 * therapist when the re-seed is off - replays the dialogue
 * through the synthetic microphone into a real recording, runs the whole
 * pipeline and reports the attribution facts (speaker split, uncertain
 * turns, attribution wall time). No per-turn ground truth exists for the
 * fixture: the accuracy verdict is a physical iPad session (M4 L167), the
 * distributions themselves come from the calibration section below.
 */
export class TwoVoiceDiarizationState {
    public static readonly PLAYBACK_SPEED = 10;
    public static readonly DEFAULT_WAV_FILE_NAME = 'podcast_16k.wav';
    public static readonly DEFAULT_ENROLLMENT_CLOSE_FILE_NAME = 'onboarding-close-16k.wav';
    /** The scenario name of the bench run directory: each run records its
     * encounter in the purge manifest of Documents/e2e/<scenario>-<timestamp>/. */
    public static readonly RUN_SCENARIO_NAME = 'diarization-2voices';

    /** Solo-range chunking for the calibration section: one embedding per chunk, the profile is the mean. */
    public static readonly CALIBRATION_CHUNK_MS = 10_000;

    /** The bench run id the metrics land under: date and time, readable and
     * sortable, so recent benchs tell apart from older ones in the jsonl. */
    public static getMetricsRunName(now: Dayjs): string {
        return `diarization-2voices-${now.format('YYYY-MM-DD HH:mm')}`;
    }

    public readonly state$ = observable(new BenchCheckReading(TwoVoiceDiarizationState.createPendingChecks()));
    public readonly enrollmentWavFileName$ = observable(TwoVoiceDiarizationState.DEFAULT_ENROLLMENT_CLOSE_FILE_NAME);
    /** Optional far capture: an empty name enrolls the therapist close-only. */
    public readonly enrollmentFarWavFileName$ = observable('');
    /** When off, the bench reuses the therapist already enrolled on the device
     * instead of rewriting its voice reference. */
    public readonly isTherapistReseedEnabled$ = observable(true);
    /** Optional encounter uuid an explicit purge deletes on top of the manifest
     * leftovers: a bench run from before the purge manifests. */
    public readonly purgeUuid$ = observable('');
    /** The result line of the last purge action, shown under the purge button. */
    public readonly purgeReport$ = observable<string | null>(null);

    /** The calibration section's own check list, independent of the diarization run above. */
    public readonly calibrationState$ = observable(
        new BenchCheckReading(TwoVoiceDiarizationState.createCalibrationPendingChecks()),
    );

    public readonly therapistStartMs$ = observable('0');

    public readonly therapistEndMs$ = observable('0');

    public readonly patientStartMs$ = observable('0');

    public readonly patientEndMs$ = observable('0');

    private latestAttributionWallMs = 0;

    public constructor(
        private readonly logger: AppLogger,
        private readonly encounterRecorder: EncounterRecorder,
        private readonly pipelineLifecycle: PipelineLifecycle,
        private readonly pipelineActivity: PipelineActivity,
        private readonly therapistSeeder: TherapistSeeder,
        private readonly therapistVoiceReferenceLoader: TherapistVoiceReferenceLoader,
        private readonly encounterRepository: EncounterRepository,
        private readonly encounterPurge: E2eEncounterPurge,
        private readonly audioFileDecoder: AudioFileDecoder,
        private readonly speakerVectorExtractor: SpeakerVectorExtractor,
    ) {}

    public isLoading(): boolean {
        return this.state$.isLoading.get();
    }

    public setEnrollmentWavFileName(input: string): void {
        this.enrollmentWavFileName$.set(input);
    }

    public setEnrollmentFarWavFileName(input: string): void {
        this.enrollmentFarWavFileName$.set(input);
    }

    public setTherapistReseedEnabled(input: boolean): void {
        this.isTherapistReseedEnabled$.set(input);
    }

    public setPurgeUuid(input: string): void {
        this.purgeUuid$.set(input);
    }

    public setTherapistStartMs(input: string): void {
        this.therapistStartMs$.set(input);
    }

    public setTherapistEndMs(input: string): void {
        this.therapistEndMs$.set(input);
    }

    public setPatientStartMs(input: string): void {
        this.patientStartMs$.set(input);
    }

    public setPatientEndMs(input: string): void {
        this.patientEndMs$.set(input);
    }

    public isCalibrationFormValid(): boolean {
        return (
            TwoVoiceDiarizationState.isOrderedRange(
                Number.parseInt(this.therapistStartMs$.get(), 10),
                Number.parseInt(this.therapistEndMs$.get(), 10),
            ) &&
            TwoVoiceDiarizationState.isOrderedRange(
                Number.parseInt(this.patientStartMs$.get(), 10),
                Number.parseInt(this.patientEndMs$.get(), 10),
            )
        );
    }

    public isFormValid(): boolean {
        return this.enrollmentWavFileName$.get().trim().length > 0;
    }

    /** Purges the bench encounters the run manifests list, plus the encounter
     * whose uuid the form names, and reports the purge count. */
    public async purgeBenchEncounters(): Promise<void> {
        try {
            const nbLeftovers = await this.encounterPurge.purgeLeftovers();
            const nbNamedTargets = await this.purgeNamedEncounter(this.purgeUuid$.get().trim());
            this.state$.error.set(null);
            this.purgeReport$.set(`purged ${nbLeftovers + nbNamedTargets} bench encounters`);
        } catch (error: unknown) {
            const message = ErrorMessage.describe(error);
            this.purgeReport$.set(null);
            this.state$.error.set(message);
        }
    }

    /** @throws {BenchmarkException} When a bench step fails, after reporting it in the state. */
    public async runWithFormValues(): Promise<void> {
        if (!this.isFormValid()) {
            throw new BenchmarkException('The enrollment wav file name is required', 'ENROLLMENT_FILE_REQUIRED');
        }
        await this.run(
            TwoVoiceDiarizationState.getDocumentsPath(TwoVoiceDiarizationState.DEFAULT_WAV_FILE_NAME),
            TwoVoiceDiarizationState.getDocumentsPath(this.enrollmentWavFileName$.get().trim()),
            this.enrollmentFarWavFileName$.get().trim().length > 0
                ? TwoVoiceDiarizationState.getDocumentsPath(this.enrollmentFarWavFileName$.get().trim())
                : null,
            this.isTherapistReseedEnabled$.get(),
        );
    }

    public async run(
        sessionWavPath: string,
        enrollmentWavPath: string,
        enrollmentFarWavPath: string | null,
        isTherapistReseedEnabled = true,
    ): Promise<void> {
        this.state$.set(new BenchCheckReading(TwoVoiceDiarizationState.createPendingChecks(), true));
        const runDirectory = new ScenarioRunDirectory();
        await runDirectory.open(TwoVoiceDiarizationState.RUN_SCENARIO_NAME);
        // the attribution wall spans the capture AND the whole pipeline: the
        // subscription lives until the report, not until the capture ends
        const attributionUnsubscribe = this.trackAttributionJob();
        try {
            if (isTherapistReseedEnabled) {
                await this.seedTherapist(enrollmentWavPath, enrollmentFarWavPath);
            } else {
                await this.requireEnrolledTherapist();
            }
            const encounter = await this.captureReplay(sessionWavPath, runDirectory);
            await this.reportAttribution(encounter, sessionWavPath);
        } catch (error: unknown) {
            const message = ErrorMessage.describe(error);
            this.state$.error.set(message);
            this.logger.error('[TwoVoiceDiarizationState] failed', { message });
            throw error;
        } finally {
            attributionUnsubscribe();
            this.state$.isLoading.set(false);
        }
    }

    /** The attribution facts of a transcript: the speaker split, the turns
     * below the display threshold and the ones left unattributed. Static for
     * the tests. */
    /** @throws {BenchmarkException} When a calibration range is invalid or a bench step fails, after reporting it in the state. */
    public async runCalibrationWithFormValues(): Promise<void> {
        if (!this.isCalibrationFormValid()) {
            throw new BenchmarkException('Both solo ranges must have start before end', 'INVALID_RANGE');
        }
        const wavPath = TwoVoiceDiarizationState.getDocumentsPath(TwoVoiceDiarizationState.DEFAULT_WAV_FILE_NAME);
        await this.runCalibration(
            wavPath,
            new TimeRange(
                Number.parseInt(this.therapistStartMs$.get(), 10),
                Number.parseInt(this.therapistEndMs$.get(), 10),
            ),
            new TimeRange(Number.parseInt(this.patientStartMs$.get(), 10), Number.parseInt(this.patientEndMs$.get(), 10)),
        );
    }

    public async runCalibration(wavPath: string, therapistRange: TimeRange, patientRange: TimeRange): Promise<void> {
        this.calibrationState$.set(
            new BenchCheckReading(TwoVoiceDiarizationState.createCalibrationPendingChecks(), true),
        );

        try {
            await this.seedCalibrationReference(wavPath, therapistRange);
            const cells = await this.scoreCalibrationProfiles(wavPath, therapistRange, patientRange);
            this.writeCalibrationMetrics(cells, wavPath);
            this.reportCalibrationSeparation(cells);
        } catch (error: unknown) {
            const message = ErrorMessage.describe(error);
            this.calibrationState$.error.set(message);
            this.logger.error('[TwoVoiceDiarizationState] calibration failed', { message });
            throw error;
        } finally {
            this.calibrationState$.isLoading.set(false);
        }
    }

    /** One cell per (actual voice, enrolled profile): the similarity distribution of one voice's chunks against a profile. Static for the tests. */
    public static scoreSimilarityMatrix(similarities: readonly SpeakerLineSimilarity[]): readonly SimilarityCell[] {
        const grouped = new Map<string, number[]>();
        for (const entry of similarities) {
            const key = `${entry.actualVoice}->${entry.profile}`;
            grouped.set(key, [...(grouped.get(key) ?? []), entry.similarity]);
        }

        return [...grouped.entries()].map(([key, values]) => {
            const [actualVoice, profile] = key.split('->');

            return new SimilarityCell(
                actualVoice,
                profile,
                Math.min(...values),
                Math.max(...values),
                values.length,
                SimilarityCell.getMean(values),
            );
        });
    }

    public static summarizeTurns(turns: readonly SpeechTurn[]): TwoVoiceAttributionSummary {
        let nbTherapistTurns = 0;
        let nbPatientTurns = 0;
        let nbUnattributedTurns = 0;
        let nbUncertainTurns = 0;
        for (const turn of turns) {
            if (turn.speakerLabel === SpeechTurn.THERAPIST_SPEAKER_LABEL) {
                nbTherapistTurns += 1;
            } else if (turn.speakerLabel === VoiceLabel.PATIENT) {
                nbPatientTurns += 1;
            } else {
                nbUnattributedTurns += 1;
            }
            if (
                turn.speakerConfidence !== null &&
                turn.speakerConfidence < EncounterTranscriptFormatter.UNCERTAIN_SPEAKER_BELOW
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

    private async seedCalibrationReference(wavPath: string, therapistRange: TimeRange): Promise<void> {
        this.markCalibrationRunning(SmokeCheckId.CalibrationSeparation);
        const therapist = await this.therapistSeeder.seedFromRecording(
            wavPath,
            therapistRange,
            TherapistEnrollmentState.DEV_ACCOUNT,
        );
        const reference = await this.therapistVoiceReferenceLoader.load();
        if (reference === null) {
            throw new BenchmarkException(
                `The seeded therapist ${therapist.getUuid()} resolved no voice reference`,
                'NO_VOICE_REFERENCE',
            );
        }
    }

    /** Profiles one biocode per solo range from its chunk vectors, then scores every chunk against every profile. */
    private async scoreCalibrationProfiles(
        wavPath: string,
        therapistRange: TimeRange,
        patientRange: TimeRange,
    ): Promise<readonly SimilarityCell[]> {
        const therapistChunks = await this.extractCalibrationChunkVectors(wavPath, therapistRange);
        const patientChunks = await this.extractCalibrationChunkVectors(wavPath, patientRange);
        if (therapistChunks.length === 0 || patientChunks.length === 0) {
            throw new BenchmarkException('A solo range is too short for even one chunk of speech', 'RANGE_TOO_SHORT');
        }
        const profiles = new Map<string, Biocode>([
            [VoiceLabel.THERAPIST, Biocode.of(TwoVoiceDiarizationState.getMeanProfile(therapistChunks))],
            [VoiceLabel.PATIENT, Biocode.of(TwoVoiceDiarizationState.getMeanProfile(patientChunks))],
        ]);

        const similarities: SpeakerLineSimilarity[] = [];
        for (const [actualVoice, chunks] of [
            [VoiceLabel.THERAPIST, therapistChunks],
            [VoiceLabel.PATIENT, patientChunks],
        ] as const) {
            for (const chunkVector of chunks) {
                const chunkBiocode = Biocode.of(chunkVector);
                for (const [profile, profileBiocode] of profiles) {
                    similarities.push(
                        new SpeakerLineSimilarity(actualVoice, profile, chunkBiocode.getSimilarityTo(profileBiocode)),
                    );
                }
            }
        }

        return TwoVoiceDiarizationState.scoreSimilarityMatrix(similarities);
    }

    private async extractCalibrationChunkVectors(wavPath: string, range: TimeRange): Promise<SpeakerVector[]> {
        const vectors: SpeakerVector[] = [];
        let chunkStartMs = range.startMs;
        while (chunkStartMs < range.endMs) {
            const chunkEndMs = Math.min(chunkStartMs + TwoVoiceDiarizationState.CALIBRATION_CHUNK_MS, range.endMs);
            const pcm = await this.audioFileDecoder.decodeRange(wavPath, new TimeRange(chunkStartMs, chunkEndMs));
            vectors.push(await this.speakerVectorExtractor.extract(pcm));
            chunkStartMs = chunkEndMs;
        }

        return vectors;
    }

    private writeCalibrationMetrics(cells: readonly SimilarityCell[], wavPath: string): void {
        const writer = new BenchMetricsWriter(
            `speaker-calibration-${Date.now()}`,
            TwoVoiceDiarizationState.getDocumentsPath('bench/speaker-calibration-metrics.jsonl'),
        );
        for (const cell of cells) {
            const labels = { wavPath, actual: cell.actualVoice, profile: cell.profile };
            writer.record('similarity_mean', cell.getMeanSimilarity(), 'similarity', labels);
            writer.record('similarity_min', cell.minSimilarity, 'similarity', labels);
            writer.record('similarity_max', cell.maxSimilarity, 'similarity', labels);
            writer.record('similarity_nb_chunks', cell.nbChunks, 'count', labels);
        }
        void writer.flush();
    }

    private reportCalibrationSeparation(cells: readonly SimilarityCell[]): void {
        const genuine = cells.filter((cell) => cell.actualVoice === cell.profile);
        const impostor = cells.filter((cell) => cell.actualVoice !== cell.profile);
        const summary = cells
            .map(
                (cell) =>
                    `${cell.actualVoice}->${cell.profile}: mean ${cell.getMeanSimilarity().toFixed(3)} over ${cell.nbChunks} chunks`,
            )
            .join(', ');
        if (genuine.length === 0 || impostor.length === 0) {
            this.markCalibrationFailed(
                SmokeCheckId.CalibrationSeparation,
                summary,
                'both solo ranges are required to cross-match',
            );
            return;
        }
        const calibration = DiarizationCalibration.calibrated();
        const isSeparated =
            genuine.every((cell) => cell.minSimilarity >= calibration.therapistNamingFloor) &&
            impostor.every((cell) => cell.maxSimilarity < calibration.therapistNamingFloor);
        if (!isSeparated) {
            this.markCalibrationFailed(
                SmokeCheckId.CalibrationSeparation,
                summary,
                `genuine and impostor distributions overlap the ${calibration.therapistNamingFloor} threshold`,
            );
            return;
        }
        this.markCalibrationPassed(SmokeCheckId.CalibrationSeparation, summary);
    }

    /** The profile of one solo range: the mean of its chunk vectors, re-normalized to unit length. */
    private static getMeanProfile(chunks: readonly SpeakerVector[]): SpeakerVector {
        const nbDimensions = chunks[0].vector.length;
        const mean = new Array<number>(nbDimensions).fill(0);
        let confidenceSum = 0;
        for (const chunk of chunks) {
            for (let dimension = 0; dimension < nbDimensions; dimension += 1) {
                mean[dimension] += chunk.vector[dimension];
            }
            confidenceSum += chunk.confidence;
        }
        const magnitude = Math.sqrt(mean.reduce((sum, value) => sum + value * value, 0));
        const normalized = magnitude === 0 ? mean : mean.map((value) => value / magnitude);

        return new SpeakerVector(normalized, confidenceSum / chunks.length);
    }

    private static isOrderedRange(startMs: number, endMs: number): boolean {
        return Number.isFinite(startMs) && Number.isFinite(endMs) && startMs >= 0 && endMs > startMs;
    }

    private markCalibrationRunning(checkId: SmokeCheckId): void {
        this.updateCalibrationCheck(checkId, SmokeCheckStatus.Running, '', null);
    }

    private markCalibrationPassed(checkId: SmokeCheckId, summary: string): void {
        this.updateCalibrationCheck(checkId, SmokeCheckStatus.Passed, summary, null);
    }

    private markCalibrationFailed(checkId: SmokeCheckId, summary: string, failureReason: string): void {
        this.updateCalibrationCheck(checkId, SmokeCheckStatus.Failed, summary, failureReason);
    }

    /** @throws {BenchmarkException} When the calibration check is not in the state. */
    private updateCalibrationCheck(
        checkId: SmokeCheckId,
        status: SmokeCheckStatus,
        summary: string,
        failureReason: string | null,
    ): void {
        const checks = this.calibrationState$.checks.get();
        if (!checks.some((check) => check.id === checkId)) {
            throw new BenchmarkException(`Smoke check ${checkId} is missing from the state`, 'CHECK_MISSING');
        }
        this.calibrationState$.checks.set(
            checks.map((check) => (check.id === checkId ? check.withStatus(status, summary, failureReason) : check)),
        );
    }

    private static createCalibrationPendingChecks(): SmokeCheck[] {
        return [
            SmokeCheck.create(
                SmokeCheckId.CalibrationSeparation,
                'genuine vs impostor similarity across voice profiles',
            ),
        ];
    }

    private async seedTherapist(wavPath: string, enrollmentFarWavPath: string | null): Promise<void> {
        this.markRunning(SmokeCheckId.DiarizationEnrollment);
        const closeRecording = new EnrollmentRecording(wavPath, await this.readWholeFileRange(wavPath));
        const farRecording =
            enrollmentFarWavPath !== null
                ? new EnrollmentRecording(enrollmentFarWavPath, await this.readWholeFileRange(enrollmentFarWavPath))
                : null;
        const therapist = await this.therapistSeeder.seedFromRecording(
            closeRecording.recordingPath,
            closeRecording.voiceRange,
            TherapistEnrollmentState.DEV_ACCOUNT,
            farRecording,
        );
        const reference = await this.therapistVoiceReferenceLoader.load();
        if (reference === null) {
            throw new BenchmarkException('The seeded therapist resolved no voice reference', 'NO_VOICE_REFERENCE');
        }
        const farSummary = farRecording === null ? 'close only' : `close + far (${farRecording.recordingPath})`;
        this.markPassed(
            SmokeCheckId.DiarizationEnrollment,
            `therapist ${therapist.getUuid()} seeded from ${closeRecording.recordingPath} (${closeRecording.voiceRange.endMs} ms), ${farSummary}`,
        );
    }

    /** With the re-seed off, the bench runs on the therapist already enrolled
     * on the device: the run needs an existing voice reference, never a fresh
     * seeding. */
    private async requireEnrolledTherapist(): Promise<void> {
        this.markRunning(SmokeCheckId.DiarizationEnrollment);
        const reference = await this.therapistVoiceReferenceLoader.load();
        if (reference === null) {
            throw new BenchmarkException('No enrolled therapist to reuse: run the re-seed first', 'NO_VOICE_REFERENCE');
        }
        this.markPassed(SmokeCheckId.DiarizationEnrollment, 'reusing the enrolled therapist (no re-seed)');
    }

    /** The enrollment reads the capture in full: the range spans the file's measured duration. */
    private async readWholeFileRange(wavPath: string): Promise<TimeRange> {
        return new TimeRange(0, await CaptureAssertion.readFixtureDurationMs(wavPath));
    }

    private async captureReplay(wavPath: string, runDirectory: ScenarioRunDirectory): Promise<Encounter> {
        this.markRunning(SmokeCheckId.DiarizationCapture);
        // a capture never competes with a backfill: the pipeline drains first,
        // so the capture and the running forwards never share the JS thread
        await this.pipelineLifecycle.waitUntilIdle();
        const audioDurationMs = await CaptureAssertion.readFixtureDurationMs(wavPath);
        await SecureRecorder.installSyntheticMicrophone(wavPath, TwoVoiceDiarizationState.PLAYBACK_SPEED);
        try {
            const encounterUuid = await this.encounterRecorder.start();
            // the source announces its own exhaustion: a JS timer never fires
            // during a long replay (observed twice on the iPad Pro)
            await SecureRecorder.waitForSyntheticExhaustion();
            await this.encounterRecorder.stop();
            const encounter = await this.encounterRepository.findOne({ uuid: encounterUuid });
            if (encounter == null) {
                throw new BenchmarkException(`The recording persisted no encounter (${encounterUuid})`, 'NO_ENCOUNTER');
            }
            // the run manifest hands the bench encounter to the next purge:
            // a killed bench never loads the next boot with its leftover
            await runDirectory.recordEncounter(encounter.getUuid());
            // the final pass destroys the .dat: the byte-identity assertion reads
            // the recording before the pipeline ends (the ScenarioRunner order)
            await this.assertCapture(wavPath, encounter);
            await this.pipelineLifecycle.waitUntilIdle();
            this.markPassed(
                SmokeCheckId.DiarizationCapture,
                `encounter ${encounterUuid} captured ${(audioDurationMs / 1000).toFixed(0)} s of dialogue (x${TwoVoiceDiarizationState.PLAYBACK_SPEED})`,
            );

            return encounter;
        } finally {
            await SecureRecorder.uninstallSyntheticMicrophone();
        }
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
        const transcription = await this.encounterRepository.findTranscription(encounter);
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
     * wall time from the first reservation of the job to its last update. */
    private trackAttributionJob(): () => void {
        let jobStartedAtMs = 0;
        return this.pipelineActivity.subscribe((reading) => {
            const job = reading.currentStepJob;
            if (job?.step !== StepKey.SpeakerAttribution) {
                return;
            }
            if (jobStartedAtMs === 0) {
                jobStartedAtMs = Date.now();
            }
            this.latestAttributionWallMs = Date.now() - jobStartedAtMs;
        });
    }

    /** The named target of an explicit purge: one encounter the manifests do
     * not know (a bench run from before them). Zero when the form is empty. */
    private async purgeNamedEncounter(encounterUuid: string): Promise<number> {
        if (encounterUuid.length === 0) {
            return 0;
        }
        const encounter = await this.encounterRepository.findOne({ uuid: encounterUuid });
        if (encounter == null) {
            throw new BenchmarkException(`No encounter ${encounterUuid} to purge`, 'ENCOUNTER_NOT_FOUND');
        }
        await this.encounterPurge.purgeEncounter(encounter);

        return 1;
    }

    private writeMetrics(summary: TwoVoiceAttributionSummary, wavPath: string): void {
        const writer = new BenchMetricsWriter(
            TwoVoiceDiarizationState.getMetricsRunName(dayjs.utc()),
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
            Container.get(TherapistVoiceReferenceLoader),
            Container.get(EncounterRepository),
            Container.get(E2eEncounterPurge),
            Container.get(AudioFileDecoder),
            Container.get(SpeakerVectorExtractor),
        ),
);
