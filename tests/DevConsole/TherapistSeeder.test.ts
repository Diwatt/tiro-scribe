jest.mock('@/Core/Container', () => ({
    Container: {
        register: jest.fn(),
        get: (key: unknown): unknown => {
            if (key === require('@/Repository/TherapistRepository').TherapistRepository) {
                return mockRepository;
            }
            if (key === require('@/Repository/EncounterRepository').EncounterRepository) {
                return mockEncounterRepository;
            }

            return undefined;
        },
    },
}));

jest.mock('@/Database/Database', () => ({
    Database: {
        getDatabaseKey: () => 'probe-db-key',
    },
}));

const mockRepository = {
    persist: jest.fn().mockResolvedValue(undefined),
    findAll: jest.fn().mockResolvedValue([]),
    delete: jest.fn().mockResolvedValue(undefined),
};

const mockEncounterRepository = {
    reassignAllTo: jest.fn().mockResolvedValue(undefined),
};

jest.mock('expo-file-system', () => jest.requireActual('expo-file-system'));

import { File } from 'expo-file-system';
import { TherapistSeeder } from '@/DevConsole/Seed/TherapistSeeder';
import { EnrollmentRecording } from '@/DevConsole/Seed/EnrollmentRecording';
import { AudioIngestException } from '@/DevConsole/Exception/AudioIngestException';
import { AudioFileReader } from '@/DevConsole/Ingest/AudioFileReader';
import { TimeRange } from '@/DevConsole/Value/TimeRange';
import { ReferenceDistance, SpeakerModelContract } from '@/InferenceModel/SpeakerRecognition';

const RECORDING_PATH = '/data/user/0/files/scene_01.wav';
const FAR_RECORDING_PATH = '/data/user/0/files/scene_far_01.wav';
const VOICE_RANGE = new TimeRange(5_000, 35_000);
const ACCOUNT = {
    email: 'dev@tiro-scribe.local',
    password: 'dev-password-123',
    defaultLanguageTag: 'fr',
    qualifications: ['Psychiatrist'],
    experience: '5',
    methods: ['CBT'],
};

const createDeps = () => {
    const therapist = {
        uuid: 'therapist-uuid-7',
        email: 'dev@tiro-scribe.local',
        setBiocode: jest.fn(),
        setBiocodeModelVersion: jest.fn(),
        setFarVector: jest.fn(),
        getFarVector: () => [0.1, 0.2, 0.3],
    };
    const therapistAccount = { create: jest.fn().mockReturnValue({ therapist, artifacts: { recoveryCode: 'code' } }) };
    const calibrator = {
        generateBiocode: jest.fn().mockResolvedValue({
            getVector: () => [0.1, 0.2, 0.3],
            getConfidence: () => 0.98,
        }),
    };
    const audioFileDecoder = { decodeRange: jest.fn().mockResolvedValue(new Float32Array(480)) };
    const logger = { info: jest.fn(), warn: jest.fn(), debug: jest.fn(), error: jest.fn() };

    return {
        therapist,
        therapistAccount,
        calibrator,
        audioFileDecoder,
        repository: mockRepository,
        logger,
        seeder: new TherapistSeeder(
            therapistAccount as never,
            calibrator as never,
            audioFileDecoder as never,
            logger as never,
        ),
    };
};

describe('TherapistSeeder', () => {
    const recordingFile = (): File => new File(AudioFileReader.toFileUri(RECORDING_PATH));

    const writeRecording = (path: string = RECORDING_PATH): void => {
        const file = new File(AudioFileReader.toFileUri(path));
        file.parentDirectory.create({ intermediates: true, idempotent: true });
        file.write(new Uint8Array(96_078));
    };

    beforeEach(() => {
        jest.clearAllMocks();
        const file = recordingFile();
        if (file.exists) {
            file.delete();
        }
    });

    it('creates the therapist with the biocode of the voice range and replaces the previous one', async () => {
        writeRecording();
        const staleProfile = { uuid: 'therapist-uuid-old' };
        mockRepository.findAll.mockResolvedValue([staleProfile, { uuid: 'therapist-uuid-7' }]);
        const deps = createDeps();

        const therapist = await deps.seeder.seedFromRecording(RECORDING_PATH, VOICE_RANGE, ACCOUNT);

        expect(deps.therapistAccount.create).toHaveBeenCalledWith(ACCOUNT);
        expect(deps.audioFileDecoder.decodeRange).toHaveBeenCalledWith(RECORDING_PATH, VOICE_RANGE);
        expect(deps.calibrator.generateBiocode).toHaveBeenCalledWith(expect.any(Float32Array), ReferenceDistance.Close);
        expect(deps.therapist.setBiocode).toHaveBeenCalledWith([0.1, 0.2, 0.3]);
        expect(deps.therapist.setBiocodeModelVersion).toHaveBeenCalledWith(SpeakerModelContract.MODEL_VERSION);
        expect(deps.therapist.setFarVector).not.toHaveBeenCalled();
        expect(deps.repository.persist).toHaveBeenCalledWith(therapist);
        expect(mockEncounterRepository.reassignAllTo).toHaveBeenCalledTimes(1);
        expect(mockEncounterRepository.reassignAllTo).toHaveBeenCalledWith('therapist-uuid-7');
        expect(deps.repository.delete).toHaveBeenCalledTimes(1);
        expect(deps.repository.delete).toHaveBeenCalledWith(staleProfile);
        expect(mockEncounterRepository.reassignAllTo.mock.invocationCallOrder[0]).toBeLessThan(
            deps.repository.delete.mock.invocationCallOrder[0],
        );

    });

    it('keeps the far capture as its own reference when given, never merged into the close one', async () => {
        writeRecording();
        const farFile = new File(AudioFileReader.toFileUri(FAR_RECORDING_PATH));
        farFile.parentDirectory.create({ intermediates: true, idempotent: true });
        farFile.write(new Uint8Array(96_078));
        const deps = createDeps();

        try {
            await deps.seeder.seedFromRecording(
                RECORDING_PATH,
                VOICE_RANGE,
                ACCOUNT,
                new EnrollmentRecording(FAR_RECORDING_PATH, new TimeRange(0, 6_000)),
            );

            expect(deps.calibrator.generateBiocode).toHaveBeenNthCalledWith(
                1,
                expect.any(Float32Array),
                ReferenceDistance.Close,
            );
            expect(deps.calibrator.generateBiocode).toHaveBeenNthCalledWith(
                2,
                expect.any(Float32Array),
                ReferenceDistance.Far,
            );
            expect(deps.audioFileDecoder.decodeRange).toHaveBeenNthCalledWith(
                2,
                FAR_RECORDING_PATH,
                new TimeRange(0, 6_000),
            );
            expect(deps.therapist.setBiocode).toHaveBeenCalledWith([0.1, 0.2, 0.3]);
            expect(deps.therapist.setFarVector).toHaveBeenCalledWith([0.1, 0.2, 0.3]);
        } finally {
            if (farFile.exists) {
                farFile.delete();
            }
        }
    });

    it('rejects with AUDIO_FILE_MISSING when the far recording does not exist', async () => {
        writeRecording();
        const deps = createDeps();

        await expect(
            deps.seeder.seedFromRecording(
                RECORDING_PATH,
                VOICE_RANGE,
                ACCOUNT,
                new EnrollmentRecording(FAR_RECORDING_PATH, new TimeRange(0, 6_000)),
            ),
        ).rejects.toThrow('Audio file not found');

        expect(deps.therapistAccount.create).not.toHaveBeenCalled();
        expect(deps.audioFileDecoder.decodeRange).not.toHaveBeenCalled();
    });

    it('rejects with INVALID_SEGMENT when the far range is invalid', async () => {
        writeRecording();
        writeRecording(FAR_RECORDING_PATH);
        const farFile = new File(AudioFileReader.toFileUri(FAR_RECORDING_PATH));
        const deps = createDeps();

        try {
            await expect(
                deps.seeder.seedFromRecording(
                    RECORDING_PATH,
                    VOICE_RANGE,
                    ACCOUNT,
                    new EnrollmentRecording(FAR_RECORDING_PATH, new TimeRange(6_000, 0)),
                ),
            ).rejects.toThrow('Invalid range');

            expect(deps.therapistAccount.create).not.toHaveBeenCalled();
            expect(deps.audioFileDecoder.decodeRange).not.toHaveBeenCalled();
        } finally {
            if (farFile.exists) {
                farFile.delete();
            }
        }
    });

    it('seeds once when two calls race and both callers share the result', async () => {
        writeRecording();
        const deps = createDeps();
        let resolveDecode: (samples: Float32Array) => void = () => undefined;
        const decodePromise = new Promise<Float32Array>((resolve) => {
            resolveDecode = resolve;
        });
        deps.audioFileDecoder.decodeRange.mockReturnValueOnce(decodePromise);

        const first = deps.seeder.seedFromRecording(RECORDING_PATH, VOICE_RANGE, ACCOUNT);
        const second = deps.seeder.seedFromRecording(RECORDING_PATH, VOICE_RANGE, ACCOUNT);

        expect(deps.therapistAccount.create).toHaveBeenCalledTimes(1);
        resolveDecode(new Float32Array(480));
        const [firstTherapist, secondTherapist] = await Promise.all([first, second]);

        expect(secondTherapist).toBe(firstTherapist);
        expect(deps.repository.persist).toHaveBeenCalledTimes(1);
        expect(mockEncounterRepository.reassignAllTo).toHaveBeenCalledTimes(1);
    });

    it('releases the seed lock after a failure so a later call seeds', async () => {
        writeRecording();
        const deps = createDeps();
        deps.audioFileDecoder.decodeRange.mockRejectedValueOnce(new Error('decode failed'));

        await expect(deps.seeder.seedFromRecording(RECORDING_PATH, VOICE_RANGE, ACCOUNT)).rejects.toThrow(
            'decode failed',
        );
        await expect(deps.seeder.seedFromRecording(RECORDING_PATH, VOICE_RANGE, ACCOUNT)).resolves.toBe(deps.therapist);

        expect(deps.therapistAccount.create).toHaveBeenCalledTimes(2);
        expect(deps.repository.persist).toHaveBeenCalledTimes(1);
    });

    it('never logs the email or anything derived from the master key', async () => {
        writeRecording();
        const deps = createDeps();

        await deps.seeder.seedFromRecording(RECORDING_PATH, VOICE_RANGE, ACCOUNT);

        const logged = JSON.stringify(deps.logger.info.mock.calls);
        expect(logged).not.toContain('dev@tiro-scribe.local');
        expect(logged).not.toContain('master-key');
        expect(logged).not.toContain('keyFingerprint');
    });

    it('rejects with AUDIO_FILE_MISSING when the recording does not exist', async () => {
        const deps = createDeps();

        await expect(deps.seeder.seedFromRecording(RECORDING_PATH, VOICE_RANGE, ACCOUNT)).rejects.toThrow(
            AudioIngestException,
        );
        await expect(deps.seeder.seedFromRecording(RECORDING_PATH, VOICE_RANGE, ACCOUNT)).rejects.toThrow(
            'Audio file not found',
        );

        expect(deps.therapistAccount.create).not.toHaveBeenCalled();
    });

    it('rejects with INVALID_SEGMENT when the range is invalid', async () => {
        writeRecording();
        const deps = createDeps();

        await expect(
            deps.seeder.seedFromRecording(RECORDING_PATH, new TimeRange(35_000, 5_000), ACCOUNT),
        ).rejects.toThrow('Invalid range');

        expect(deps.therapistAccount.create).not.toHaveBeenCalled();
        expect(deps.audioFileDecoder.decodeRange).not.toHaveBeenCalled();
    });
});
