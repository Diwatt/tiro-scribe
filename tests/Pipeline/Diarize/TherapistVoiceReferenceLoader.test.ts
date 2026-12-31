import { AppLogger } from '@/Core/AppLogger';
import { ReferenceDistance, SpeakerModelContract } from '@/InferenceModel/SpeakerRecognition';
import { ProjectionMatrix } from '@/Math/ProjectionMatrix';
import { TherapistVoiceReferenceLoader } from '@/Pipeline/Diarize/TherapistVoiceReferenceLoader';

const mockLogger = { debug: jest.fn(), error: jest.fn() } as unknown as AppLogger;

const makeTherapist = (
    farVector: number[] = [],
    modelVersion: string = SpeakerModelContract.MODEL_VERSION,
) => ({
    uuid: 'therapist-uuid-7',
    getBiocode: () => [0.5, 0.5, 0.5, 0.5],
    getBiocodeModelVersion: () => modelVersion,
    getFarVector: () => farVector,
});

const makeEnrollment = (
    therapist: object | null = makeTherapist(),
    embeddingDimensions = 4,
    projectionKey: string | null = 'derived-key',
): {
    enrollment: TherapistVoiceReferenceLoader;
    biocodeProjectionKey: { getDerivedKey: jest.Mock };
    projectionFactory: { create: jest.Mock };
} => {
    const biocodeProjectionKey = { getDerivedKey: jest.fn(() => projectionKey) };
    const patientRotation = new ProjectionMatrix(new Float32Array([1, 1, 1, 1]));
    const projectionFactory = { create: jest.fn(() => patientRotation) };
    const runtime = { getModel: jest.fn(async () => ({ getConfig: () => ({ embeddingDim: embeddingDimensions }) })) };
    const enrollment = new TherapistVoiceReferenceLoader(
        { findCurrent: jest.fn().mockResolvedValue(therapist) } as never,
        biocodeProjectionKey as never,
        runtime as never,
        projectionFactory as never,
        mockLogger,
    );

    return { enrollment, biocodeProjectionKey, projectionFactory };
};

describe('TherapistVoiceReferenceLoader', () => {
    it('should build the therapist voice reference: derived projection key, patient rotation at embedding dim, close reference', async () => {
        const { enrollment, biocodeProjectionKey, projectionFactory } = makeEnrollment();

        const reference = await enrollment.load();

        expect(biocodeProjectionKey.getDerivedKey).toHaveBeenCalledTimes(1);
        expect(projectionFactory.create).toHaveBeenCalledWith('derived-key', 4);
        expect(reference?.therapistUuid).toBe('therapist-uuid-7');
        expect(reference?.closeVector).toEqual([0.5, 0.5, 0.5, 0.5]);
        expect(reference?.hasFarVector()).toBe(false);
        expect(reference?.patientRotation.dimension).toBe(4);
    });

    it('should carry the far capture when it matches the embedding dimension', async () => {
        const farVector = [1, 0, 0, 0];
        const { enrollment } = makeEnrollment(makeTherapist(farVector));

        const reference = await enrollment.load();

        expect(reference?.farVector).toEqual(farVector);
        expect(reference?.hasFarVector()).toBe(true);
        expect(reference?.similarityTo(farVector).distance).toBe(ReferenceDistance.Far);
    });

    it('should degrade to close-only when the far capture carries another embedding dimension', async () => {
        const { enrollment } = makeEnrollment(makeTherapist(new Array<number>(128).fill(0.1)));

        const reference = await enrollment.load();

        expect(reference?.hasFarVector()).toBe(false);
        expect(reference?.closeVector).toEqual([0.5, 0.5, 0.5, 0.5]);
        expect(mockLogger.debug).toHaveBeenCalledWith(
            '[TherapistVoiceReferenceLoader] far reference dropped',
            expect.objectContaining({ storedDimensions: 128, expectedDimensions: 4 }),
        );
    });

    it('should return null without touching the projection when the database is locked', async () => {
        const { enrollment, projectionFactory } = makeEnrollment(makeTherapist(), 4, null);

        expect(await enrollment.load()).toBeNull();
        expect(projectionFactory.create).not.toHaveBeenCalled();
        expect(mockLogger.debug).toHaveBeenCalledWith(
            '[TherapistVoiceReferenceLoader] diarization unavailable',
            expect.objectContaining({ reason: 'database locked, no projection key' }),
        );
    });

    it('should return null when the store holds no therapist at all', async () => {
        const { enrollment } = makeEnrollment(null);

        expect(await enrollment.load()).toBeNull();
    });

    it('should log only a debug fingerprint of the projection key, never the key itself', async () => {
        const debug = jest.fn();
        const info = jest.fn();
        const enrollment = new TherapistVoiceReferenceLoader(
            { findCurrent: jest.fn().mockResolvedValue(makeTherapist()) } as never,
            { getDerivedKey: jest.fn(() => 'derived-key') } as never,
            {
                getModel: jest.fn(async () => ({ getConfig: () => ({ embeddingDim: 4 }) })),
            } as never,
            { create: jest.fn(() => new ProjectionMatrix(new Float32Array([1, 1, 1, 1]))) } as never,
            { debug, error: jest.fn(), info } as unknown as AppLogger,
        );

        await enrollment.load();

        expect(info).not.toHaveBeenCalled();
        expect(JSON.stringify(debug.mock.calls)).not.toContain('derived-key');
        expect(debug).toHaveBeenCalledWith('[TherapistVoiceReferenceLoader] voice reference resolved', {
            therapistUuid: 'therapist-uuid-7',
            hasFarVector: false,
            keyFingerprint: expect.stringMatching(/^len=\d+ hash=\d+$/),
        });
    });

    it('should return null on a legacy biocode measured at another embedding dimension, without touching the projection', async () => {
        const legacyTherapist = {
            uuid: 'therapist-legacy-128',
            getBiocode: () => new Array<number>(128).fill(0.1),
            getBiocodeModelVersion: () => SpeakerModelContract.MODEL_VERSION,
        };
        const { enrollment, projectionFactory } = makeEnrollment(legacyTherapist, 512);

        expect(await enrollment.load()).toBeNull();
        expect(projectionFactory.create).not.toHaveBeenCalled();
        expect(mockLogger.debug).toHaveBeenCalledWith(
            '[TherapistVoiceReferenceLoader] diarization unavailable',
            expect.objectContaining({ storedDimensions: 128, expectedDimensions: 512 }),
        );
    });

    it('should return null on a biocode measured by another speaker model generation, without touching the projection', async () => {
        const { enrollment, projectionFactory } = makeEnrollment(makeTherapist([], 'speaker-campp@1.1.0'));

        expect(await enrollment.load()).toBeNull();
        expect(projectionFactory.create).not.toHaveBeenCalled();
        expect(mockLogger.debug).toHaveBeenCalledWith(
            '[TherapistVoiceReferenceLoader] diarization unavailable',
            expect.objectContaining({
                reason: 'therapist voice reference carries another speaker model version, recalibration required',
                storedModelVersion: 'speaker-campp@1.1.0',
                expectedModelVersion: SpeakerModelContract.MODEL_VERSION,
            }),
        );
    });
});
