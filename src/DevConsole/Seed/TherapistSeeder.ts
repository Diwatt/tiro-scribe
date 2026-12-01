import { File } from 'expo-file-system';
import { AppLogger } from '@/Core/AppLogger';
import { Container } from '@/Core/Container';
import { Database } from '@/Database/Database';
import { DatabaseSurvivalProbe } from '@/Database/DatabaseSurvivalProbe';
import { Therapist } from '@/Entity/Therapist';
import { VoiceCalibrator } from '@/InferenceModel/SpeakerRecognition/VoiceCalibrator';
import { EncounterRepository, TherapistRepository } from '@/Repository';
import { MasterKeyVault } from '@/Security/MasterKeyVault';
import type { CreateTherapistInput } from '@/Security/TherapistAccount';
import { TherapistAccount } from '@/Security/TherapistAccount';
import type { TimeRange } from '../Data/TimeRange';
import { AudioIngestException } from '../Exception/AudioIngestException';
import { AudioFileDecoder } from '../Ingest/AudioFileDecoder';
import { AudioFileReader } from '../Ingest/AudioFileReader';

/**
 * Creates the dev therapist with a biocode computed from a time range of a recording where only the therapist
 * speaks, and replaces any previous therapist (the app keeps a single one).
 */
export class TherapistSeeder {
    public constructor(
        private readonly therapistAccount: TherapistAccount,
        private readonly masterKeyVault: MasterKeyVault,
        private readonly voiceCalibrator: VoiceCalibrator,
        private readonly audioFileDecoder: AudioFileDecoder,
        private readonly logger: AppLogger,
    ) {}

    /** @throws {AudioIngestException} When the recording is missing or the range is invalid. */
    public async seedFromRecording(
        recordingPath: string,
        voiceRange: TimeRange,
        account: CreateTherapistInput,
    ): Promise<Therapist> {
        if (!new File(AudioFileReader.toFileUri(recordingPath)).exists) {
            throw new AudioIngestException(`Audio file not found: ${recordingPath}`, 'AUDIO_FILE_MISSING');
        }

        if (!voiceRange.isValid()) {
            throw new AudioIngestException(
                `Invalid range: start=${voiceRange.startMs}ms, end=${voiceRange.endMs}ms`,
                'INVALID_SEGMENT',
            );
        }

        const { therapist, artifacts } = this.therapistAccount.create(account);
        const voiceSamples = await this.audioFileDecoder.decodeRange(recordingPath, voiceRange);
        const biocode = await this.voiceCalibrator.generateBiocode(artifacts.masterKey, voiceSamples);
        therapist.setBiocode(biocode.projectedVector);

        const repository = Container.get(TherapistRepository);
        await repository.persist(therapist);
        await Container.get(EncounterRepository).reassignAllTo(therapist.uuid);
        await this.deleteOtherTherapists(therapist.uuid);
        await this.masterKeyVault.save(therapist.uuid, artifacts.masterKey);
        await DatabaseSurvivalProbe.run(Database.getDatabaseKey(), this.logger);

        this.logger.info('TherapistSeeder: therapist seeded', {
            uuid: therapist.uuid,
            nbVoiceSamples: voiceSamples.length,
            biocodeLength: biocode.projectedVector.length,
            confidence: biocode.confidence,
        });

        return therapist;
    }

    /** Lookups pick the single therapist: a stale one must not survive a re-seed. */
    private async deleteOtherTherapists(keptUuid: string): Promise<void> {
        const repository = Container.get(TherapistRepository);
        for (const other of await repository.findAll()) {
            if (other.uuid !== keptUuid) {
                await repository.delete(other);
            }
        }
    }
}

Container.register(
    TherapistSeeder,
    () =>
        new TherapistSeeder(
            Container.get(TherapistAccount),
            Container.get(MasterKeyVault),
            Container.get(VoiceCalibrator),
            Container.get(AudioFileDecoder),
            Container.get(AppLogger),
        ),
);
