import { observable } from '@legendapp/state';
import { Paths } from 'expo-file-system';
import { AppLogger } from '@/Core/AppLogger';
import { Container } from '@/Core/Container';
import {
    Biocode,
    SpeakerVector,
    SpeakerVectorExtractor,
    type TherapistVoiceReference,
} from '@/InferenceModel/SpeakerRecognition';
import { DiarizationCalibration } from '@/Pipeline/Diarize/Value/DiarizationCalibration';
import { VoiceLabel } from '@/Pipeline/Diarize/Value/VoiceLabel';
import { TherapistVoiceReferenceLoader } from '@/Service/TherapistVoiceReferenceLoader';
import { BenchMetricsWriter } from '../Benchmark/BenchMetricsWriter';
import { BenchmarkException } from '../Exception/BenchmarkException';
import { AudioFileDecoder } from '../Ingest/AudioFileDecoder';
import { TherapistSeeder } from '../Seed/TherapistSeeder';
import { BenchCheckSnapshot } from '../Value/BenchCheckSnapshot';
import { SimilarityCell } from '../Value/SimilarityCell';
import { SmokeCheck, SmokeCheckId, SmokeCheckStatus } from '../Value/SmokeCheck';
import { SpeakerLineSimilarity } from '../Value/SpeakerLineSimilarity';
import { TimeRange } from '../Value/TimeRange';
import { TherapistEnrollmentState } from './TherapistEnrollmentState';

/**
 * SpeakerCalibrationState - the calibration harness of the speaker match
 * threshold: on the real dialogue fixture it extracts voice vectors from two
 * known solo ranges (therapist, patient), cut into fixed chunks, and scores
 * every chunk against both voice profiles in the raw embedding space - the
 * same space the in-session split names voices in. The genuine and impostor
 * similarity distributions come out measured - the cross-match behind the
 * 0.75 therapist naming floor the in-session split stands on.
 */
export class SpeakerCalibrationState {
    public static readonly DEFAULT_WAV_FILE_NAME = 'podcast_16k.wav';
    /** Solo-range chunking: one CAM++ embedding per chunk, the profile is the mean. */
    public static readonly CHUNK_MS = 10_000;

    public readonly state$ = observable(new BenchCheckSnapshot(SpeakerCalibrationState.createPendingChecks()));
    public readonly therapistStartMs = observable('0');
    public readonly therapistEndMs = observable('0');
    public readonly patientStartMs = observable('0');
    public readonly patientEndMs = observable('0');

    public constructor(
        private readonly logger: AppLogger,
        private readonly therapistSeeder: TherapistSeeder,
        private readonly therapistVoiceReferenceLoader: TherapistVoiceReferenceLoader,
        private readonly audioFileDecoder: AudioFileDecoder,
        private readonly speakerVectorExtractor: SpeakerVectorExtractor,
    ) {}

    public isLoading(): boolean {
        return this.state$.isLoading.get();
    }

    public setTherapistStartMs(input: string): void {
        this.therapistStartMs.set(input);
    }

    public setTherapistEndMs(input: string): void {
        this.therapistEndMs.set(input);
    }

    public setPatientStartMs(input: string): void {
        this.patientStartMs.set(input);
    }

    public setPatientEndMs(input: string): void {
        this.patientEndMs.set(input);
    }

    public isFormValid(): boolean {
        return (
            SpeakerCalibrationState.isOrderedRange(
                Number.parseInt(this.therapistStartMs.get(), 10),
                Number.parseInt(this.therapistEndMs.get(), 10),
            ) &&
            SpeakerCalibrationState.isOrderedRange(
                Number.parseInt(this.patientStartMs.get(), 10),
                Number.parseInt(this.patientEndMs.get(), 10),
            )
        );
    }

    /** @throws {BenchmarkException} When a bench step fails, after reporting it in the state. */
    public async runWithFormValues(): Promise<void> {
        if (!this.isFormValid()) {
            throw new BenchmarkException('Both solo ranges must have start before end', 'INVALID_RANGE');
        }
        const wavPath = SpeakerCalibrationState.getDocumentsPath(SpeakerCalibrationState.DEFAULT_WAV_FILE_NAME);
        await this.run(
            wavPath,
            new TimeRange(
                Number.parseInt(this.therapistStartMs.get(), 10),
                Number.parseInt(this.therapistEndMs.get(), 10),
            ),
            new TimeRange(Number.parseInt(this.patientStartMs.get(), 10), Number.parseInt(this.patientEndMs.get(), 10)),
        );
    }

    public async run(wavPath: string, therapistRange: TimeRange, patientRange: TimeRange): Promise<void> {
        this.state$.set(new BenchCheckSnapshot(SpeakerCalibrationState.createPendingChecks(), true));

        try {
            await this.seedAndGetReference(wavPath, therapistRange);
            const cells = await this.scoreProfiles(wavPath, therapistRange, patientRange);
            this.writeMetrics(cells, wavPath);
            this.reportSeparation(cells);
        } catch (error: unknown) {
            const message = error instanceof Error ? error.message : String(error);
            this.state$.error.set(message);
            this.logger.error('[SpeakerCalibrationState] failed', { message });
            throw error;
        } finally {
            this.state$.isLoading.set(false);
        }
    }

    /** One cell per (actual voice, enrolled profile): the similarity
     * distribution of one voice's chunks against a profile biocode. Static
     * for the tests. */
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

    private async seedAndGetReference(wavPath: string, therapistRange: TimeRange): Promise<TherapistVoiceReference> {
        this.markRunning(SmokeCheckId.CalibrationSeparation);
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

        return reference;
    }

    /** Profiles one biocode per solo range from its chunk vectors, then
     * scores every chunk against every profile - genuine entries against the
     * chunk's own profile, impostor entries against the other one. */
    private async scoreProfiles(
        wavPath: string,
        therapistRange: TimeRange,
        patientRange: TimeRange,
    ): Promise<readonly SimilarityCell[]> {
        const therapistChunks = await this.extractChunkVectors(wavPath, therapistRange);
        const patientChunks = await this.extractChunkVectors(wavPath, patientRange);
        if (therapistChunks.length === 0 || patientChunks.length === 0) {
            throw new BenchmarkException('A solo range is too short for even one chunk of speech', 'RANGE_TOO_SHORT');
        }
        const profiles = new Map<string, Biocode>([
            [VoiceLabel.THERAPIST, Biocode.of(SpeakerCalibrationState.getMeanProfileOf(therapistChunks))],
            [VoiceLabel.PATIENT, Biocode.of(SpeakerCalibrationState.getMeanProfileOf(patientChunks))],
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

        return SpeakerCalibrationState.scoreSimilarityMatrix(similarities);
    }

    private async extractChunkVectors(wavPath: string, range: TimeRange): Promise<SpeakerVector[]> {
        const vectors: SpeakerVector[] = [];
        let chunkStartMs = range.startMs;
        while (chunkStartMs < range.endMs) {
            const chunkEndMs = Math.min(chunkStartMs + SpeakerCalibrationState.CHUNK_MS, range.endMs);
            const pcm = await this.audioFileDecoder.decodeRange(wavPath, new TimeRange(chunkStartMs, chunkEndMs));
            vectors.push(await this.speakerVectorExtractor.extract(pcm));
            chunkStartMs = chunkEndMs;
        }

        return vectors;
    }

    private writeMetrics(cells: readonly SimilarityCell[], wavPath: string): void {
        const writer = new BenchMetricsWriter(
            `speaker-calibration-${Date.now()}`,
            SpeakerCalibrationState.getDocumentsPath('bench/speaker-calibration-metrics.jsonl'),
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

    private reportSeparation(cells: readonly SimilarityCell[]): void {
        const genuine = cells.filter((cell) => cell.actualVoice === cell.profile);
        const impostor = cells.filter((cell) => cell.actualVoice !== cell.profile);
        const summary = cells
            .map(
                (cell) =>
                    `${cell.actualVoice}->${cell.profile}: mean ${cell.getMeanSimilarity().toFixed(3)} over ${cell.nbChunks} chunks`,
            )
            .join(', ');
        if (genuine.length === 0 || impostor.length === 0) {
            this.markFailed(
                SmokeCheckId.CalibrationSeparation,
                summary,
                'both solo ranges are required to cross-match',
            );
            return;
        }
        const calibration = DiarizationCalibration.create();
        const isSeparated =
            genuine.every((cell) => cell.minSimilarity >= calibration.therapistNamingFloor) &&
            impostor.every((cell) => cell.maxSimilarity < calibration.therapistNamingFloor);
        if (!isSeparated) {
            this.markFailed(
                SmokeCheckId.CalibrationSeparation,
                summary,
                `genuine and impostor distributions overlap the ${calibration.therapistNamingFloor} threshold`,
            );
            return;
        }
        this.markPassed(SmokeCheckId.CalibrationSeparation, summary);
    }

    /** The profile of one solo range: the mean of its chunk vectors, re-
     * normalized to unit length, with the chunks' mean confidence. */
    private static getMeanProfileOf(chunks: readonly SpeakerVector[]): SpeakerVector {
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
            SmokeCheck.create(
                SmokeCheckId.CalibrationSeparation,
                'genuine vs impostor similarity across voice profiles',
            ),
        ];
    }

    private static getDocumentsPath(relativePath: string): string {
        return `${Paths.document.uri.replace('file://', '')}${relativePath}`;
    }
}

Container.register(
    SpeakerCalibrationState,
    () =>
        new SpeakerCalibrationState(
            Container.get(AppLogger),
            Container.get(TherapistSeeder),
            Container.get(TherapistVoiceReferenceLoader),
            Container.get(AudioFileDecoder),
            Container.get(SpeakerVectorExtractor),
        ),
);
