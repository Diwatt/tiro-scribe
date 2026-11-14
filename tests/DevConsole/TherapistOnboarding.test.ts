jest.mock('@/Core/Container', () => ({
    Container: {
        register: jest.fn(),
        get: jest.fn(() => undefined),
    },
}));

const mockRepository = {
    persist: jest.fn().mockResolvedValue(undefined),
    findAll: jest.fn().mockResolvedValue([]),
    delete: jest.fn().mockResolvedValue(undefined),
};

jest.mock('@/Database/Database', () => ({
    Database: {
        getEntityManager: () => ({
            getRepository: () => mockRepository,
        }),
        getDatabaseKey: () => 'probe-db-key',
    },
}));

jest.mock('expo-file-system', () => jest.requireActual('expo-file-system'));

import { File } from 'expo-file-system';
import { TherapistOnboarding } from '@/DevConsole/Fixture/TherapistOnboarding';
import { SourceIngestException } from '@/DevConsole/Ingest/SourceIngestException';
import { AudioFileReader } from '@/DevConsole/Ingest/AudioFileReader';
import { AudioSegment } from '@/DevConsole/Data/AudioSegment';

const SOURCE_AUDIO = '/data/user/0/files/scene_01.wav';
const SEGMENT = new AudioSegment(5_000, 35_000);
const THERAPIST_INPUT = {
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
    const forge = { create: jest.fn().mockReturnValue({ therapist, artifacts: { masterKey: 'master-key' } }) };
    const vault = { save: jest.fn().mockResolvedValue(undefined) };
    const calibrator = {
        generateBiocode: jest.fn().mockResolvedValue({ projectedVector: [0.1, 0.2, 0.3], confidence: 0.98 }),
    };
    const segmentExtractor = { extract: jest.fn().mockResolvedValue(new Float32Array(480)) };
    const logger = { info: jest.fn(), warn: jest.fn(), debug: jest.fn(), error: jest.fn() };

    return {
        therapist,
        forge,
        vault,
        calibrator,
        segmentExtractor,
        repository: mockRepository,
        logger,
        onboarding: new TherapistOnboarding(
            forge as never,
            vault as never,
            calibrator as never,
            segmentExtractor as never,
            logger as never,
        ),
    };
};

describe('TherapistOnboarding', () => {
    const sourceFile = (): File => new File(AudioFileReader.toFileUri(SOURCE_AUDIO));

    const seedSourceAudio = (): void => {
        const file = sourceFile();
        file.parentDirectory.create({ intermediates: true, idempotent: true });
        file.write(new Uint8Array(96_078));
    };

    beforeEach(() => {
        jest.clearAllMocks();
        const file = sourceFile();
        if (file.exists) {
            file.delete();
        }
    });

    it('creates, calibrates and persists the therapist from the audio segment', async () => {
        seedSourceAudio();
        const staleProfile = { uuid: 'therapist-uuid-old' };
        mockRepository.findAll.mockResolvedValue([staleProfile]);
        const deps = createDeps();

        const therapist = await deps.onboarding.createFromAudio(SOURCE_AUDIO, SEGMENT, THERAPIST_INPUT);

        expect(deps.forge.create).toHaveBeenCalledWith(THERAPIST_INPUT);
        expect(deps.segmentExtractor.extract).toHaveBeenCalledWith(SOURCE_AUDIO, SEGMENT);
        expect(deps.calibrator.generateBiocode).toHaveBeenCalledWith(
            'master-key',
            expect.any(Float32Array),
        );
        expect(deps.therapist.setBiocode).toHaveBeenCalledWith([0.1, 0.2, 0.3]);
        expect(deps.repository.persist).toHaveBeenCalledWith(therapist);
        expect(deps.repository.delete).toHaveBeenCalledWith(staleProfile);
        expect(deps.vault.save).toHaveBeenCalledWith('therapist-uuid-7', 'master-key');
    });

    it('rejects with AUDIO_FILE_MISSING when the source file does not exist', async () => {
        const deps = createDeps();

        await expect(deps.onboarding.createFromAudio(SOURCE_AUDIO, SEGMENT, THERAPIST_INPUT)).rejects.toThrow(
            SourceIngestException,
        );
        await expect(deps.onboarding.createFromAudio(SOURCE_AUDIO, SEGMENT, THERAPIST_INPUT)).rejects.toThrow(
            'Audio file not found',
        );

        expect(deps.forge.create).not.toHaveBeenCalled();
    });

    it('rejects with INVALID_SEGMENT when the segment is invalid', async () => {
        seedSourceAudio();
        const deps = createDeps();

        await expect(
            deps.onboarding.createFromAudio(SOURCE_AUDIO, new AudioSegment(35_000, 5_000), THERAPIST_INPUT),
        ).rejects.toThrow('Invalid segment');

        expect(deps.forge.create).not.toHaveBeenCalled();
        expect(deps.segmentExtractor.extract).not.toHaveBeenCalled();
    });
});
