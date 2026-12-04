import { Cryptography } from '@/Security';
import { ProjectionMatrixFactory } from '@/Math';
import { ReferenceDistance } from '../../../src/InferenceModel/SpeakerRecognition/ReferenceDistance';
import { TherapistVoiceReference } from '../../../src/InferenceModel/SpeakerRecognition/TherapistVoiceReference';

const CLOSE = [1, 0, 0, 0];
const FAR = [0, 1, 0, 0];

const makeReference = (farVector: number[] = []): TherapistVoiceReference => {
    const rotation = new ProjectionMatrixFactory(new Cryptography(), 'voice-reference-test').create(
        'test-master-key',
        4,
    );

    return new TherapistVoiceReference('therapist-uuid-1', CLOSE, farVector, rotation);
};

describe('TherapistVoiceReference', () => {
    it('answers the close reference alone when no far capture exists', () => {
        const reference = makeReference();

        expect(reference.hasFarVector()).toBe(false);

        const match = reference.similarityTo(CLOSE);
        expect(match.similarity).toBeCloseTo(1, 10);
        expect(match.distance).toBe(ReferenceDistance.Close);

        const against = reference.similarityTo(FAR);
        expect(against.similarity).toBeCloseTo(0, 10);
        expect(against.distance).toBe(ReferenceDistance.Close);
    });

    it('answers the winning reference of the raw-space max when both exist', () => {
        const reference = makeReference(FAR);

        expect(reference.hasFarVector()).toBe(true);

        const nearClose = reference.similarityTo(CLOSE);
        expect(nearClose.similarity).toBeCloseTo(1, 10);
        expect(nearClose.distance).toBe(ReferenceDistance.Close);

        const nearFar = reference.similarityTo(FAR);
        expect(nearFar.similarity).toBeCloseTo(1, 10);
        expect(nearFar.distance).toBe(ReferenceDistance.Far);

        const between = reference.similarityTo([Math.SQRT1_2, Math.SQRT1_2, 0, 0]);
        expect(between.similarity).toBeCloseTo(Math.SQRT1_2, 6);
        expect(between.distance).toBe(ReferenceDistance.Close);
    });

    it('keeps the close reference on a tie between the two distances', () => {
        const diagonal = [Math.SQRT1_2, Math.SQRT1_2, 0, 0];
        const reference = makeReference(FAR);

        const match = reference.similarityTo(diagonal);

        expect(match.similarity).toBeCloseTo(Math.SQRT1_2, 6);
        expect(match.distance).toBe(ReferenceDistance.Close);
    });
});
