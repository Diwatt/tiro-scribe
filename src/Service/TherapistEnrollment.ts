import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import { AppLogger } from '@/Core/AppLogger';
import { Container } from '@/Core/Container';
import { SpeakerId } from '@/InferenceModel/SpeakerRecognition';
import { InferenceModelRegistry } from '@/InferenceModel/InferenceModelRegistry';
import { Biocode, TherapistVoiceReference } from '@/InferenceModel/SpeakerRecognition';
import { ProjectionMatrixFactory } from '@/Math/ProjectionMatrixFactory';
import { TherapistRepository } from '@/Repository';
import { MasterKeyVault } from '@/Security/MasterKeyVault';

dayjs.extend(utc);

/**
 * TherapistEnrollment - resolves the enrolled therapist into the voice
 * reference the diarization pass compares every segment against: their stored
 * biocode and the projection matrix rebuilt from their master key at the
 * speaker embedding dimension. The key never leaves this service; only a log
 * fingerprint does. Null when no therapist row exists.
 */
export class TherapistEnrollment {
    public constructor(
        private readonly therapistRepository: TherapistRepository,
        private readonly masterKeyVault: MasterKeyVault,
        private readonly runtime: InferenceModelRegistry,
        private readonly projectionMatrixFactory: ProjectionMatrixFactory,
        private readonly logger: AppLogger,
    ) {}

    public async findVoiceReference(): Promise<TherapistVoiceReference | null> {
        const therapist = await this.therapistRepository.findCurrent();
        if (therapist == null) {
            this.logger.debug('[TherapistEnrollment] diarization unavailable', { reason: 'no therapist on file' });

            return null;
        }

        const masterKey = await this.masterKeyVault.load(therapist.uuid);
        const speakerId = await this.runtime.getModel<SpeakerId>(SpeakerId.CAPABILITY);
        const projectionMatrix = this.projectionMatrixFactory.create(masterKey, speakerId.getConfig().embeddingDim);
        const biocode = new Biocode(therapist.getBiocode(), 1, dayjs.utc());
        const reference = new TherapistVoiceReference(therapist.uuid, biocode, projectionMatrix);

        this.logger.debug('[TherapistEnrollment] voice reference resolved', {
            therapistUuid: reference.therapistUuid,
            keyFingerprint: TherapistEnrollment.keyFingerprint(masterKey),
        });

        return reference;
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
    TherapistEnrollment,
    () =>
        new TherapistEnrollment(
            Container.get(TherapistRepository),
            Container.get(MasterKeyVault),
            Container.get(InferenceModelRegistry),
            Container.get(ProjectionMatrixFactory),
            Container.get(AppLogger),
        ),
);
