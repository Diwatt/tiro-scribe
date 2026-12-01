import { observable } from '@legendapp/state';
import { Paths } from 'expo-file-system';
import { AppLogger } from '@/Core/AppLogger';
import { Container } from '@/Core/Container';
import {
    type Biocode,
    BiocodeFactory,
    SpeakerVector,
    SpeakerVectorExtractor,
    type TherapistVoiceReference,
} from '@/InferenceModel/SpeakerRecognition';
import { DiarizationPolicy } from '@/Pipeline/Diarize/DiarizationPolicy';
import { EncounterDiarizer } from '@/Pipeline/Diarize/EncounterDiarizer';
import { TherapistEnrollment } from '@/Service/TherapistEnrollment';
import { BenchMetricsWriter } from '../Benchmark/BenchMetricsWriter';
import { BenchCheckSnapshot } from '../Data/BenchCheckSnapshot';
import { SmokeCheck, SmokeCheckId, SmokeCheckStatus } from '../Data/SmokeCheck';
import { TimeRange } from '../Data/TimeRange';
import { BenchmarkException } from '../Exception/BenchmarkException';
import { AudioFileDecoder } from '../Ingest/AudioFileDecoder';
import { TherapistSeeder } from '../Seed/TherapistSeeder';
import { TherapistEnrollmentState } from './TherapistEnrollmentState';

/**
 * SpeakerCalibrationState - the calibration harness of the speaker match
 * threshold: on the real dialogue fixture it extracts voice vectors from two
 * known solo ranges (therapist, patient), cut into fixed chunks, projects
 * them with the therapist's matrix and scores every chunk against both voice
 * profiles. The genuine and impostor similarity distributions come out
 * measured - the cross-match behind the 0.75 therapist naming floor the
 * in-session split stands on.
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
        private readonly therapistEnrollment: TherapistEnrollment,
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
            const reference = await this.seedAndGetReference(wavPath, therapistRange);
            const cells = await this.scoreProfiles(wavPath, therapistRange, patientRange, reference);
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
        const reference = await this.therapistEnrollment.findVoiceReference();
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
        reference: TherapistVoiceReference,
    ): Promise<readonly SimilarityCell[]> {
        const biocodeFactory = new BiocodeFactory();
        const therapistChunks = await this.extractChunkVectorsOf(wavPath, therapistRange);
        const patientChunks = await this.extractChunkVectorsOf(wavPath, patientRange);
        if (therapistChunks.length === 0 || patientChunks.length === 0) {
            throw new BenchmarkException('A solo range is too short for even one chunk of speech', 'RANGE_TOO_SHORT');
        }
        const profiles = new Map<string, Biocode>([
            [
                EncounterDiarizer.THERAPIST,
                biocodeFactory.create(
                    SpeakerCalibrationState.meanProfileOf(therapistChunks),
                    reference.projectionMatrix,
                ),
            ],
            [
                EncounterDiarizer.PATIENT,
                biocodeFactory.create(SpeakerCalibrationState.meanProfileOf(patientChunks), reference.projectionMatrix),
            ],
        ]);

        const similarities: SpeakerLineSimilarity[] = [];
        for (const [actualVoice, chunks] of [
            [EncounterDiarizer.THERAPIST, therapistChunks],
            [EncounterDiarizer.PATIENT, patientChunks],
        ] as const) {
            for (const chunkVector of chunks) {
                const chunkBiocode = biocodeFactory.create(chunkVector, reference.projectionMatrix);
                for (const [profile, profileBiocode] of profiles) {
                    similarities.push(
                        new SpeakerLineSimilarity(actualVoice, profile, chunkBiocode.getSimilarityTo(profileBiocode)),
                    );
                }
            }
        }

        return SpeakerCalibrationState.scoreSimilarityMatrix(similarities);
    }

    private async extractChunkVectorsOf(wavPath: string, range: TimeRange): Promise<SpeakerVector[]> {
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

    private async writeMetrics(cells: readonly SimilarityCell[], wavPath: string): Promise<void> {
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
        const policy = DiarizationPolicy.create();
        const isSeparated =
            genuine.every((cell) => cell.minSimilarity >= policy.therapistNamingFloor) &&
            impostor.every((cell) => cell.maxSimilarity < policy.therapistNamingFloor);
        if (!isSeparated) {
            this.markFailed(
                SmokeCheckId.CalibrationSeparation,
                summary,
                `genuine and impostor distributions overlap the ${policy.therapistNamingFloor} threshold`,
            );
            return;
        }
        this.markPassed(SmokeCheckId.CalibrationSeparation, summary);
    }

    /** The profile of one solo range: the mean of its chunk vectors, re-
     * normalized to unit length, with the chunks' mean confidence. */
    private static meanProfileOf(chunks: readonly SpeakerVector[]): SpeakerVector {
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

/** One chunk's similarity toward one enrolled profile. */
export class SpeakerLineSimilarity {
    public constructor(
        public readonly actualVoice: string,
        public readonly profile: string,
        public readonly similarity: number,
    ) {}
}

/** One (actual voice, enrolled profile) cell of the similarity matrix. */
export class SimilarityCell {
    public constructor(
        public readonly actualVoice: string,
        public readonly profile: string,
        public readonly minSimilarity: number,
        public readonly maxSimilarity: number,
        public readonly nbChunks: number,
        private readonly meanSimilarity: number,
    ) {}

    public static getMean(values: readonly number[]): number {
        return values.reduce((total, value) => total + value, 0) / values.length;
    }

    public getMeanSimilarity(): number {
        return this.meanSimilarity;
    }
}

Container.register(
    SpeakerCalibrationState,
    () =>
        new SpeakerCalibrationState(
            Container.get(AppLogger),
            Container.get(TherapistSeeder),
            Container.get(TherapistEnrollment),
            Container.get(AudioFileDecoder),
            Container.get(SpeakerVectorExtractor),
        ),
);
