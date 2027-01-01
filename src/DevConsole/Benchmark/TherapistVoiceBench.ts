import { Container } from '@/Core/Container';
import { Biocode, Voiceprint, VoiceprintExtractor } from '@/InferenceModel/SpeakerRecognition';
import { TherapistVoiceReferenceLoader } from '@/Pipeline';
import { VoiceLabel } from '@/Pipeline/Diarize/Value/VoiceLabel';
import { CaptureAssertion } from '../E2e/CaptureAssertion';
import { BenchmarkException } from '../Exception/BenchmarkException';
import { AudioFileDecoder } from '../Ingest/AudioFileDecoder';
import { EnrollmentRecording } from '../Seed/EnrollmentRecording';
import { TherapistSeeder } from '../Seed/TherapistSeeder';
import { TherapistEnrollmentState } from '../State/TherapistEnrollmentState';
import { SimilarityCell } from '../Value/SimilarityCell';
import { SpeakerLineSimilarity } from '../Value/SpeakerLineSimilarity';
import { TherapistVoiceSeed } from '../Value/TherapistVoiceSeed';
import { TimeRange } from '../Value/TimeRange';

/**
 * The therapist voice reference the two-voice bench runs on: the dev therapist seeded from the
 * captured WAV files, the enrolled reference a re-seed-free run reuses, and the calibration
 * profiles scored from the two solo ranges of the dialogue fixture.
 */
export class TherapistVoiceBench {
    /** Solo-range chunking for the calibration section: one embedding per chunk, the profile is the mean. */
    public static readonly CALIBRATION_CHUNK_MS = 10_000;

    public constructor(
        private readonly therapistSeeder: TherapistSeeder,
        private readonly therapistVoiceReferenceLoader: TherapistVoiceReferenceLoader,
        private readonly audioFileDecoder: AudioFileDecoder,
        private readonly voiceprintExtractor: VoiceprintExtractor,
    ) {}

    /** With the re-seed off, the bench runs on the therapist already enrolled on the device.
     * @throws {BenchmarkException} When no voice reference is enrolled. */
    public async requireEnrolled(): Promise<void> {
        const reference = await this.therapistVoiceReferenceLoader.load();
        if (reference === null) {
            throw new BenchmarkException('No enrolled therapist to reuse: run the re-seed first', 'NO_VOICE_REFERENCE');
        }
    }

    /** The calibration profiles: the reference seeded from the therapist solo range, then every
     * chunk of both ranges scored against both profiles.
     * @throws {BenchmarkException} When the seeded therapist resolves no reference or a range is too short. */
    public async scoreCalibration(
        wavPath: string,
        therapistRange: TimeRange,
        patientRange: TimeRange,
    ): Promise<readonly SimilarityCell[]> {
        await this.seedCalibrationReference(wavPath, therapistRange);

        return this.scoreProfiles(wavPath, therapistRange, patientRange);
    }

    /** One cell per (actual voice, enrolled profile): the similarity distribution of one voice's chunks against a profile. */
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

    /** The dev therapist seeded from the enrollment captures, the reference read back after.
     * @throws {BenchmarkException} When the seeded therapist resolves no voice reference. */
    public async seedFromCaptures(
        enrollmentWavPath: string,
        enrollmentFarWavPath: string | null,
    ): Promise<TherapistVoiceSeed> {
        const closeRecording = new EnrollmentRecording(
            enrollmentWavPath,
            await this.readWholeFileRange(enrollmentWavPath),
        );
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

        return new TherapistVoiceSeed(
            therapist.getUuid(),
            closeRecording.recordingPath,
            closeRecording.voiceRange.endMs,
            farRecording === null ? null : farRecording.recordingPath,
        );
    }

    private async extractChunkVoiceprints(wavPath: string, range: TimeRange): Promise<Voiceprint[]> {
        const voiceprints: Voiceprint[] = [];
        let chunkStartMs = range.startMs;
        while (chunkStartMs < range.endMs) {
            const chunkEndMs = Math.min(chunkStartMs + TherapistVoiceBench.CALIBRATION_CHUNK_MS, range.endMs);
            const pcm = await this.audioFileDecoder.decodeRange(wavPath, new TimeRange(chunkStartMs, chunkEndMs));
            voiceprints.push(await this.voiceprintExtractor.extract(pcm));
            chunkStartMs = chunkEndMs;
        }

        return voiceprints;
    }

    /** Profiles one biocode per solo range from its chunk voiceprints, then scores every chunk against every profile.
     * @throws {BenchmarkException} When a solo range does not carry one chunk of speech. */
    private async scoreProfiles(
        wavPath: string,
        therapistRange: TimeRange,
        patientRange: TimeRange,
    ): Promise<readonly SimilarityCell[]> {
        const therapistChunks = await this.extractChunkVoiceprints(wavPath, therapistRange);
        const patientChunks = await this.extractChunkVoiceprints(wavPath, patientRange);
        if (therapistChunks.length === 0 || patientChunks.length === 0) {
            throw new BenchmarkException('A solo range is too short for even one chunk of speech', 'RANGE_TOO_SHORT');
        }
        const profiles = new Map<string, Biocode>([
            [VoiceLabel.THERAPIST, Biocode.of(TherapistVoiceBench.getMeanProfile(therapistChunks))],
            [VoiceLabel.PATIENT, Biocode.of(TherapistVoiceBench.getMeanProfile(patientChunks))],
        ]);

        const similarities: SpeakerLineSimilarity[] = [];
        for (const [actualVoice, chunks] of [
            [VoiceLabel.THERAPIST, therapistChunks],
            [VoiceLabel.PATIENT, patientChunks],
        ] as const) {
            for (const chunkVoiceprint of chunks) {
                const chunkBiocode = Biocode.of(chunkVoiceprint);
                for (const [profile, profileBiocode] of profiles) {
                    similarities.push(
                        new SpeakerLineSimilarity(actualVoice, profile, chunkBiocode.getSimilarityTo(profileBiocode)),
                    );
                }
            }
        }

        return TherapistVoiceBench.scoreSimilarityMatrix(similarities);
    }

    /** The enrollment reads the capture in full: the range spans the file's measured duration. */
    private async readWholeFileRange(wavPath: string): Promise<TimeRange> {
        return new TimeRange(0, await CaptureAssertion.readFixtureDurationMs(wavPath));
    }

    /** @throws {BenchmarkException} When the seeded therapist resolves no voice reference. */
    private async seedCalibrationReference(wavPath: string, therapistRange: TimeRange): Promise<void> {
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

    /** The profile of one solo range: the mean of its chunk voiceprints, re-normalized to unit length. */
    private static getMeanProfile(chunks: readonly Voiceprint[]): Voiceprint {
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

        return new Voiceprint(normalized, confidenceSum / chunks.length);
    }
}

Container.register(
    TherapistVoiceBench,
    () =>
        new TherapistVoiceBench(
            Container.get(TherapistSeeder),
            Container.get(TherapistVoiceReferenceLoader),
            Container.get(AudioFileDecoder),
            Container.get(VoiceprintExtractor),
        ),
);
