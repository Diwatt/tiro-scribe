import { File } from 'expo-file-system';
import { AppLogger } from '@/Core/AppLogger';
import { Container } from '@/Core/Container';
import { Database } from '@/Database/Database';
import { DatabaseSurvivalProbe } from '@/Database/DatabaseSurvivalProbe';
import type { Therapist } from '@/Entity/Therapist';
import { type Biocode, ReferenceDistance, SpeakerModelContract } from '@/InferenceModel/SpeakerRecognition';
import { EncounterRepository, TherapistRepository } from '@/Repository';
import type { CreateTherapistInput } from '@/Security/TherapistAccountCreator';
import { TherapistAccountCreator } from '@/Security/TherapistAccountCreator';
import { VoiceCalibrator } from '@/Service';
import { AudioIngestException } from '../Exception/AudioIngestException';
import { AudioFileDecoder } from '../Ingest/AudioFileDecoder';
import { AudioFileReader } from '../Ingest/AudioFileReader';
import type { TimeRange } from '../Value/TimeRange';
import { EnrollmentRecording } from './EnrollmentRecording';

/**
 * Creates the dev therapist from one close-range enrollment capture and an
 * optional far-range one (each kept as its own raw reference, never averaged),
 * and replaces any previous therapist (the app keeps a single one).
 */
export class TherapistSeeder {
    private seedInFlight: Promise<Therapist> | null = null;

    public constructor(
        private readonly therapistAccount: TherapistAccountCreator,
        private readonly voiceCalibrator: VoiceCalibrator,
        private readonly audioFileDecoder: AudioFileDecoder,
        private readonly logger: AppLogger,
    ) {}

    /** @throws {AudioIngestException} When a recording is missing or a range is invalid. */
    public seedFromRecording(
        recordingPath: string,
        voiceRange: TimeRange,
        account: CreateTherapistInput,
        farRecording?: EnrollmentRecording | null,
    ): Promise<Therapist> {
        if (this.seedInFlight !== null) {
            return this.seedInFlight;
        }
        const seed = this.seedTherapist(recordingPath, voiceRange, account, farRecording).finally(() => {
            this.seedInFlight = null;
        });
        this.seedInFlight = seed;

        return seed;
    }

    /** One seeding at a time: two concurrent taps share the in-flight seed so a
     * second therapist UUID is never created and the writes never interleave. */
    private async seedTherapist(
        recordingPath: string,
        voiceRange: TimeRange,
        account: CreateTherapistInput,
        farRecording?: EnrollmentRecording | null,
    ): Promise<Therapist> {
        const closeRecording = new EnrollmentRecording(recordingPath, voiceRange);
        this.assertReadable(closeRecording);
        if (farRecording != null) {
            this.assertReadable(farRecording);
        }

        const { therapist } = this.therapistAccount.create(account);
        const biocode = await this.computeBiocode(closeRecording, ReferenceDistance.Close);
        therapist.setBiocode(biocode.getVector());
        therapist.setBiocodeModelVersion(SpeakerModelContract.MODEL_VERSION);
        if (farRecording != null) {
            const farBiocode = await this.computeBiocode(farRecording, ReferenceDistance.Far);
            therapist.setFarVector(farBiocode.getVector());
        }

        const repository = Container.get(TherapistRepository);
        await repository.persist(therapist);
        await Container.get(EncounterRepository).reassignAllTo(therapist.uuid);
        await this.deleteOtherTherapists(therapist.uuid);

        await DatabaseSurvivalProbe.run(Database.getDatabaseKey(), this.logger);

        this.logger.info('TherapistSeeder: therapist seeded', {
            uuid: therapist.uuid,
            biocodeLength: biocode.getVector().length,
            confidence: biocode.getConfidence(),
            farVectorLength: therapist.getFarVector().length,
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

    private assertReadable(recording: EnrollmentRecording): void {
        if (!new File(AudioFileReader.toFileUri(recording.recordingPath)).exists) {
            throw new AudioIngestException(`Audio file not found: ${recording.recordingPath}`, 'AUDIO_FILE_MISSING');
        }
        if (!recording.voiceRange.isValid()) {
            throw new AudioIngestException(
                `Invalid range: start=${recording.voiceRange.startMs}ms, end=${recording.voiceRange.endMs}ms`,
                'INVALID_SEGMENT',
            );
        }
    }

    private async computeBiocode(recording: EnrollmentRecording, distance: ReferenceDistance): Promise<Biocode> {
        const voiceSamples = await this.audioFileDecoder.decodeRange(recording.recordingPath, recording.voiceRange);

        return this.voiceCalibrator.generateBiocode(voiceSamples, distance);
    }
}

Container.register(
    TherapistSeeder,
    () =>
        new TherapistSeeder(
            Container.get(TherapistAccountCreator),
            Container.get(VoiceCalibrator),
            Container.get(AudioFileDecoder),
            Container.get(AppLogger),
        ),
);
