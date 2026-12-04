import { AppLogger } from '@/Core/AppLogger';
import { ReferenceDistance } from '@/InferenceModel/SpeakerRecognition';
import { ProjectionMatrix } from '../../src/Math/ProjectionMatrix';
import { TherapistVoiceResolver } from '../../src/Service/TherapistVoiceResolver';

const mockLogger = { debug: jest.fn(), error: jest.fn() } as unknown as AppLogger;

const makeTherapist = (farVector: number[] = []) => ({
    uuid: 'therapist-uuid-7',
    getBiocode: () => [0.5, 0.5, 0.5, 0.5],
    getFarVector: () => farVector,
});

const makeEnrollment = (
    therapist: object | null = makeTherapist(),
    embeddingDimensions = 4,
): { enrollment: TherapistVoiceResolver; vault: { load: jest.Mock }; projectionFactory: { create: jest.Mock } } => {
    const vault = { load: jest.fn(async () => 'master-key') };
    const patientRotation = new ProjectionMatrix(new Float32Array([1, 1, 1, 1]));
    const projectionFactory = { create: jest.fn(() => patientRotation) };
    const runtime = { getModel: jest.fn(async () => ({ getConfig: () => ({ embeddingDim: embeddingDimensions }) })) };
    const enrollment = new TherapistVoiceResolver(
        { findCurrent: jest.fn().mockResolvedValue(therapist) } as never,
        vault as never,
        runtime as never,
        projectionFactory as never,
        mockLogger,
    );

    return { enrollment, vault, projectionFactory };
};

describe('TherapistVoiceResolver', () => {
    it('should build the therapist voice reference: vault key, patient rotation at embedding dim, close reference', async () => {
        const { enrollment, vault, projectionFactory } = makeEnrollment();

        const reference = await enrollment.findVoiceReference();

        expect(vault.load).toHaveBeenCalledWith('therapist-uuid-7');
        expect(projectionFactory.create).toHaveBeenCalledWith('master-key', 4);
        expect(reference?.therapistUuid).toBe('therapist-uuid-7');
        expect(reference?.closeVector).toEqual([0.5, 0.5, 0.5, 0.5]);
        expect(reference?.hasFarVector()).toBe(false);
        expect(reference?.patientRotation.dimension).toBe(4);
    });

    it('should carry the far capture when it matches the embedding dimension', async () => {
        const farVector = [1, 0, 0, 0];
        const { enrollment } = makeEnrollment(makeTherapist(farVector));

        const reference = await enrollment.findVoiceReference();

        expect(reference?.farVector).toEqual(farVector);
        expect(reference?.hasFarVector()).toBe(true);
        expect(reference?.similarityTo(farVector).distance).toBe(ReferenceDistance.Far);
    });

    it('should degrade to close-only when the far capture carries another embedding dimension', async () => {
        const { enrollment } = makeEnrollment(makeTherapist(new Array<number>(128).fill(0.1)));

        const reference = await enrollment.findVoiceReference();

        expect(reference?.hasFarVector()).toBe(false);
        expect(reference?.closeVector).toEqual([0.5, 0.5, 0.5, 0.5]);
        expect(mockLogger.debug).toHaveBeenCalledWith(
            '[TherapistVoiceResolver] far reference dropped',
            expect.objectContaining({ storedDimensions: 128, expectedDimensions: 4 }),
        );
    });

    it('should return null when the store holds no therapist at all', async () => {
        const { enrollment } = makeEnrollment(null);

        expect(await enrollment.findVoiceReference()).toBeNull();
    });

    it('should return null on a legacy biocode measured at another embedding dimension, without touching the projection', async () => {
        const legacyTherapist = {
            uuid: 'therapist-legacy-128',
            getBiocode: () => new Array<number>(128).fill(0.1),
        };
        const { enrollment, projectionFactory } = makeEnrollment(legacyTherapist, 512);

        expect(await enrollment.findVoiceReference()).toBeNull();
        expect(projectionFactory.create).not.toHaveBeenCalled();
        expect(mockLogger.debug).toHaveBeenCalledWith(
            '[TherapistVoiceResolver] diarization unavailable',
            expect.objectContaining({ storedDimensions: 128, expectedDimensions: 512 }),
        );
    });
});
