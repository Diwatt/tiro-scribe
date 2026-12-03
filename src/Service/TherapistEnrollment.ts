import { AppLogger } from '@/Core/AppLogger';
import { Container } from '@/Core/Container';
import { InferenceModelRegistry } from '@/InferenceModel/InferenceModelRegistry';
import { Biocode, SpeakerId, TherapistVoiceReference } from '@/InferenceModel/SpeakerRecognition';
import { ProjectionMatrixFactory } from '@/Math/ProjectionMatrixFactory';
import { TherapistRepository } from '@/Repository';
import { MasterKeyVault } from '@/Security/MasterKeyVault';

/**
 * TherapistEnrollment - resolves the enrolled therapist into the voice
 * reference the diarization pass compares every segment against: their stored
 * raw biocode and the patient rotation rebuilt from their master key at the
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
        const embeddingDimensions = speakerId.getConfig().embeddingDim;
        if (therapist.getBiocode().length !== embeddingDimensions) {
            // A biocode persisted by an earlier speaker model (legacy 128-d
            // projections) can never match the current embeddings: the job
            // falls back to unattributed turns and the therapist re-enrolls at
            // the next onboarding instead of crashing speaker-attribution.
            this.logger.debug('[TherapistEnrollment] diarization unavailable', {
                reason: 'therapist voice reference carries another embedding dimension, recalibration required',
                storedDimensions: therapist.getBiocode().length,
                expectedDimensions: embeddingDimensions,
            });

            return null;
        }

        const patientRotation = this.projectionMatrixFactory.create(masterKey, embeddingDimensions);
        const biocode = new Biocode(therapist.getBiocode(), 1);
        const reference = new TherapistVoiceReference(therapist.uuid, biocode, patientRotation);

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
