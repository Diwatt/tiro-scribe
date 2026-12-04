import { AppLogger } from '@/Core/AppLogger';
import { Container } from '@/Core/Container';
import { InferenceModelRegistry } from '@/InferenceModel/InferenceModelRegistry';
import { SpeakerId, TherapistVoiceReference } from '@/InferenceModel/SpeakerRecognition';
import { ProjectionMatrixFactory } from '@/Math/ProjectionMatrixFactory';
import { TherapistRepository } from '@/Repository';
import { MasterKeyVault } from '@/Security/MasterKeyVault';

/**
 * TherapistVoiceResolver - resolves the enrolled therapist into the voice
 * reference the diarization pass compares every segment against: their stored
 * raw captures at the two distances (close on the biocode column, far next to
 * it - never averaged) and the patient rotation rebuilt from their master key
 * at the speaker embedding dimension. The key never leaves this service; only
 * a log fingerprint does. Null when no therapist row exists.
 */
export class TherapistVoiceResolver {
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
            this.logger.debug('[TherapistVoiceResolver] diarization unavailable', { reason: 'no therapist on file' });

            return null;
        }

        const masterKey = await this.masterKeyVault.load(therapist.uuid);
        const speakerId = await this.runtime.getModel<SpeakerId>(SpeakerId.CAPABILITY);
        const embeddingDimensions = speakerId.getConfig().embeddingDim;
        if (therapist.getBiocode().length !== embeddingDimensions) {
            // A reference persisted by an earlier speaker model (legacy 128-d
            // projections) can never match the current embeddings: the job
            // falls back to unattributed turns and the therapist re-enrolls at
            // the next onboarding instead of crashing speaker-attribution.
            this.logger.debug('[TherapistVoiceResolver] diarization unavailable', {
                reason: 'therapist voice reference carries another embedding dimension, recalibration required',
                storedDimensions: therapist.getBiocode().length,
                expectedDimensions: embeddingDimensions,
            });

            return null;
        }

        const patientRotation = this.projectionMatrixFactory.create(masterKey, embeddingDimensions);
        // A far capture carried over from another embedding dimension (or an
        // empty one) degrades the reference to close-only: naming stays alive.
        const farVector = this.compatibleFarVectorOf(therapist.getFarVector(), embeddingDimensions);
        const reference = new TherapistVoiceReference(
            therapist.uuid,
            therapist.getBiocode(),
            farVector,
            patientRotation,
        );

        this.logger.debug('[TherapistVoiceResolver] voice reference resolved', {
            therapistUuid: reference.therapistUuid,
            hasFarVector: reference.hasFarVector(),
            keyFingerprint: TherapistVoiceResolver.keyFingerprint(masterKey),
        });

        return reference;
    }

    /** The stored far capture when it matches the active embedding dimension,
     * an empty vector otherwise (the naming then runs on the close reference
     * alone). */
    private compatibleFarVectorOf(farVector: number[], embeddingDimensions: number): number[] {
        if (farVector.length === 0) {
            return farVector;
        }
        if (farVector.length !== embeddingDimensions) {
            this.logger.debug('[TherapistVoiceResolver] far reference dropped', {
                reason: 'another embedding dimension, recalibration required',
                storedDimensions: farVector.length,
                expectedDimensions: embeddingDimensions,
            });

            return [];
        }

        return farVector;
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
    TherapistVoiceResolver,
    () =>
        new TherapistVoiceResolver(
            Container.get(TherapistRepository),
            Container.get(MasterKeyVault),
            Container.get(InferenceModelRegistry),
            Container.get(ProjectionMatrixFactory),
            Container.get(AppLogger),
        ),
);
