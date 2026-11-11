import { getInfoAsync } from 'expo-file-system/legacy';
import { AppLogger } from '@/Core/AppLogger';
import { Container } from '@/Core/Container';
import { Database } from '@/Database/Database';
import { DatabaseSurvivalProbe } from '@/Database/DatabaseSurvivalProbe';
import { Therapist } from '@/Entity/Therapist';
import { VoiceCalibrator } from '@/InferenceModel/Speaker/VoiceCalibrator';
import { MasterKeyVault } from '@/Security/MasterKeyVault';
import type { CreateTherapistInput } from '@/Security/TherapistForge';
import { TherapistForge } from '@/Security/TherapistForge';
import type { AudioSegment } from '../Data/AudioSegment';
import { AudioFileReader } from '../Ingest/AudioFileReader';
import { AudioSegmentExtractor } from '../Ingest/AudioSegmentExtractor';
import { SourceIngestException } from '../Ingest/SourceIngestException';

/**
 * TherapistOnboarding – Creates a dev therapist with a biocode extracted
 * from an audio file segment.
 *
 * Flow:
 *   1. Read raw audio file → PCM (via AudioSegmentExtractor)
 *   2. Extract time-based segment → PCM segment
 *   3. PCM → biocode (via VoiceCalibrator)
 *   4. Persist therapist + store master key
 *
 * Usage:
 *   const onboarding = Container.get(TherapistOnboarding);
 *   const therapist = await onboarding.createFromAudio(
 *     '/path/to/encounter.wav',
 *     { startMs: 5000, endMs: 35000 },
 *     {
 *       email: 'dev@example.com',
 *       password: 'password',
 *       languages: ['en'],
 *       qualifications: ['Therapist'],
 *       experience: '5',
 *       methods: ['CBT'],
 *     },
 *   );
 *
 * DEV ONLY. Not for production use.
 */
export class TherapistOnboarding {
    public constructor(
        private readonly therapistForge: TherapistForge,
        private readonly vault: MasterKeyVault,
        private readonly voiceCalibrator: VoiceCalibrator,
        private readonly segmentExtractor: AudioSegmentExtractor,
        private readonly logger: AppLogger,
    ) {}

    public async createFromAudio(
        rawAudioPath: string,
        segment: AudioSegment,
        input: CreateTherapistInput,
    ): Promise<Therapist> {
        const fileInfo = await getInfoAsync(AudioFileReader.toFileUri(rawAudioPath));
        if (!fileInfo.exists) {
            throw new SourceIngestException(`Audio file not found: ${rawAudioPath}`, 'AUDIO_FILE_MISSING');
        }

        if (!segment.isValid()) {
            throw new SourceIngestException(
                `Invalid segment: start=${segment.startMs}ms, end=${segment.endMs}ms`,
                'INVALID_SEGMENT',
            );
        }

        const { therapist, artifacts } = this.therapistForge.create(input);

        this.logger.info('TherapistOnboarding: created therapist', {
            uuid: therapist.uuid,
            email: therapist.email,
        });

        const pcm = await this.segmentExtractor.extract(rawAudioPath, segment);
        this.logger.info('TherapistOnboarding: extracted segment', {
            startMs: segment.startMs,
            endMs: segment.endMs,
            samples: pcm.length,
        });

        const biocode = await this.voiceCalibrator.generateBiocode(artifacts.masterKey, pcm);
        therapist.setBiocode(biocode.projectedVector);

        const fingerprint = TherapistOnboarding.keyFingerprint(artifacts.masterKey);

        const repo = Database.getEntityManager().getRepository(Therapist);
        await repo.persist(therapist);
        // Keeps the single-therapist invariant: the dev enroll replaces any previous
        // profile (onboarding calibration included), so lookups can never pick a stale one.
        for (const other of await repo.findAll()) {
            if (other.uuid !== therapist.uuid) {
                await repo.delete(other);
            }
        }
        await this.vault.save(therapist.uuid, artifacts.masterKey);
        await DatabaseSurvivalProbe.run(Database.getDatabaseKey(), this.logger);

        this.logger.info('TherapistOnboarding: persisted therapist with biocode', {
            uuid: therapist.uuid,
            biocodeLength: biocode.projectedVector.length,
            confidence: biocode.confidence,
            keyFingerprint: fingerprint,
            biocodeHead: biocode.projectedVector.slice(0, 3).map((value) => Math.round(value * 1000) / 1000),
        });

        return therapist;
    }

    /** Diagnostic-only deterministic fingerprint (length + rolling hash), no secret material. */
    private static keyFingerprint(secret: string): string {
        let hash = 0;
        for (let index = 0; index < secret.length; index += 1) {
            hash = (hash * 31 + secret.charCodeAt(index)) % 1000000007;
        }

        return `len=${secret.length} hash=${hash}`;
    }
}

Container.register(
    TherapistOnboarding,
    () =>
        new TherapistOnboarding(
            Container.get(TherapistForge),
            Container.get(MasterKeyVault),
            Container.get(VoiceCalibrator),
            Container.get(AudioSegmentExtractor),
            Container.get(AppLogger),
        ),
);
