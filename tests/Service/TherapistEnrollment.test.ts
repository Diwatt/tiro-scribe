import { AppLogger } from '@/Core/AppLogger';
import { ProjectionMatrix } from '../../src/Math/ProjectionMatrix';
import { TherapistEnrollment } from '../../src/Service/TherapistEnrollment';

const mockLogger = { debug: jest.fn(), error: jest.fn() } as unknown as AppLogger;

const makeTherapist = () => ({
    uuid: 'therapist-uuid-7',
    getBiocode: () => [0.5, 0.5, 0.5, 0.5],
});

const makeEnrollment = (
    therapist: object | null = makeTherapist(),
): { enrollment: TherapistEnrollment; vault: { load: jest.Mock }; projectionFactory: { create: jest.Mock } } => {
    const vault = { load: jest.fn(async () => 'master-key') };
    const patientRotation = new ProjectionMatrix(new Float32Array([1, 1, 1, 1]));
    const projectionFactory = { create: jest.fn(() => patientRotation) };
    const runtime = { getModel: jest.fn(async () => ({ getConfig: () => ({ embeddingDim: 4 }) })) };
    const enrollment = new TherapistEnrollment(
        { findCurrent: jest.fn().mockResolvedValue(therapist) } as never,
        vault as never,
        runtime as never,
        projectionFactory as never,
        mockLogger,
    );

    return { enrollment, vault, projectionFactory };
};

describe('TherapistEnrollment', () => {
    it('should build the therapist voice reference: vault key, patient rotation at embedding dim, biocode', async () => {
        const { enrollment, vault, projectionFactory } = makeEnrollment();

        const reference = await enrollment.findVoiceReference();

        expect(vault.load).toHaveBeenCalledWith('therapist-uuid-7');
        expect(projectionFactory.create).toHaveBeenCalledWith('master-key', 4);
        expect(reference?.therapistUuid).toBe('therapist-uuid-7');
        expect(reference?.biocode.getVector()).toEqual([0.5, 0.5, 0.5, 0.5]);
        expect(reference?.patientRotation.dimension).toBe(4);
    });

    it('should return null when the store holds no therapist at all', async () => {
        const { enrollment } = makeEnrollment(null);

        expect(await enrollment.findVoiceReference()).toBeNull();
    });
});
