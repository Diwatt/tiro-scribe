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
import { AudioIngestException } from '@/DevConsole/Exception/AudioIngestException';
import { AudioFileReader } from '@/DevConsole/Ingest/AudioFileReader';
import { TimeRange } from '@/DevConsole/Data/TimeRange';

const RECORDING_PATH = '/data/user/0/files/scene_01.wav';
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
    };
    const therapistAccount = { create: jest.fn().mockReturnValue({ therapist, artifacts: { masterKey: 'master-key' } }) };
    const vault = { save: jest.fn().mockResolvedValue(undefined) };
    const calibrator = {
        generateBiocode: jest.fn().mockResolvedValue({ projectedVector: [0.1, 0.2, 0.3], confidence: 0.98 }),
    };
    const audioFileDecoder = { decodeRange: jest.fn().mockResolvedValue(new Float32Array(480)) };
    const logger = { info: jest.fn(), warn: jest.fn(), debug: jest.fn(), error: jest.fn() };

    return {
        therapist,
        therapistAccount,
        vault,
        calibrator,
        audioFileDecoder,
        repository: mockRepository,
        logger,
        seeder: new TherapistSeeder(
            therapistAccount as never,
            vault as never,
            calibrator as never,
            audioFileDecoder as never,
            logger as never,
        ),
    };
};

describe('TherapistSeeder', () => {
    const recordingFile = (): File => new File(AudioFileReader.toFileUri(RECORDING_PATH));

    const writeRecording = (): void => {
        const file = recordingFile();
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
        expect(deps.calibrator.generateBiocode).toHaveBeenCalledWith(
            'master-key',
            expect.any(Float32Array),
        );
        expect(deps.therapist.setBiocode).toHaveBeenCalledWith([0.1, 0.2, 0.3]);
        expect(deps.repository.persist).toHaveBeenCalledWith(therapist);
        expect(mockEncounterRepository.reassignAllTo).toHaveBeenCalledTimes(1);
        expect(mockEncounterRepository.reassignAllTo).toHaveBeenCalledWith('therapist-uuid-7');
        expect(deps.repository.delete).toHaveBeenCalledTimes(1);
        expect(deps.repository.delete).toHaveBeenCalledWith(staleProfile);
        expect(mockEncounterRepository.reassignAllTo.mock.invocationCallOrder[0]).toBeLessThan(
            deps.repository.delete.mock.invocationCallOrder[0],
        );
        expect(deps.vault.save).toHaveBeenCalledWith('therapist-uuid-7', 'master-key');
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
