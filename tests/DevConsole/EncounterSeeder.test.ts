const mockLoggerFns = {
    debug: jest.fn(),
    error: jest.fn(),
    info: jest.fn(),
    warn: jest.fn(),
};

const mockEncounterRepo = {
    persist: jest.fn(),
};

const mockQueueItemRepo = {
    persist: jest.fn(),
};

const mockStepQueue = {
    ensureQueueForEncounter: jest.fn(),
};

jest.mock('@/Core/Container', () => ({
    Container: {
        register: jest.fn(),
        get: (key: unknown): unknown => {
            if (key === require('@/Repository/EncounterRepository').EncounterRepository) {
                return mockEncounterRepo;
            }
            if (key === require('@/Repository/QueueItemRepository').QueueItemRepository) {
                return mockQueueItemRepo;
            }

            return undefined;
        },
    },
}));

jest.mock('@/Database/Database', () => ({
    Database: {},
}));

// Real entities need Stage 3 decorator metadata that Jest cannot load — see tests/Entity.
jest.mock('@/Entity/Encounter', () => ({ Encounter: require('../helpers/fakeEntities').FakeEncounter }));
jest.mock('@/Entity/QueueItem', () => ({ QueueItem: require('../helpers/fakeEntities').FakeQueueItem }));

import { EncounterSeeder } from '@/DevConsole/Seed/EncounterSeeder';
import { FixtureException } from '@/DevConsole/Exception/FixtureException';
import { EncounterStatus } from '@/Entity/Value/EncounterStatus';
import { PipelineStage } from '@/Entity/Value/PipelineStage';
import { QueueItemStatus } from '@/Entity/Value/QueueItemStatus';

const THERAPIST_UUID = 'therapist-uuid-1';
const ENCRYPTED_PATH = '/documents/fixture_abc123.dat';

const createSeeder = (): EncounterSeeder => new EncounterSeeder(mockStepQueue as never, mockLoggerFns as never);

describe('EncounterSeeder', () => {
    beforeEach(() => {
        jest.clearAllMocks();
    });

    describe('seed', () => {
        it('persists the encounter as ToProcess carrying the encrypted path and duration', async () => {
            const seeder = createSeeder();
            const seededEncounter = await seeder.seed(THERAPIST_UUID, ENCRYPTED_PATH, 65_000);

            expect(seededEncounter.encounter.getStatus()).toBe(EncounterStatus.ToProcess);
            expect(seededEncounter.encounter.getTherapistId()).toBe(THERAPIST_UUID);
            expect(seededEncounter.encounter.getEncryptedAudioPaths()).toEqual([ENCRYPTED_PATH]);
            expect(seededEncounter.encounter.getTotalDuration()).toBe(65_000);
            expect(mockEncounterRepo.persist).toHaveBeenCalledTimes(1);
            expect(mockEncounterRepo.persist).toHaveBeenCalledWith(seededEncounter.encounter);
        });

        it('persists a queue item in Waiting/Pending carrying the encounter and the encrypted path', async () => {
            const seeder = createSeeder();
            const seededEncounter = await seeder.seed(THERAPIST_UUID, ENCRYPTED_PATH, 65_000);

            expect(seededEncounter.queueItem.getEncounterId()).toBe(seededEncounter.encounter.getUuid());
            expect(seededEncounter.queueItem.getEncryptedAudioPath()).toBe(ENCRYPTED_PATH);
            expect(seededEncounter.queueItem.getPipelineStage()).toBe(PipelineStage.Waiting);
            expect(seededEncounter.queueItem.getStatus()).toBe(QueueItemStatus.Pending);
            expect(mockQueueItemRepo.persist).toHaveBeenCalledTimes(1);
            expect(mockQueueItemRepo.persist).toHaveBeenCalledWith(seededEncounter.queueItem);
        });

        it('returns a summary carrying the encounter and queue item uuids', async () => {
            const seeder = createSeeder();
            const seededEncounter = await seeder.seed(THERAPIST_UUID, ENCRYPTED_PATH, 65_000);

            expect(seededEncounter.getSummary()).toContain(seededEncounter.encounter.getUuid());
            expect(seededEncounter.getSummary()).toContain(seededEncounter.queueItem.getUuid());
        });

        it('queues every step of the graph for the seeded encounter', async () => {
            const seeder = createSeeder();
            const seededEncounter = await seeder.seed(THERAPIST_UUID, ENCRYPTED_PATH, 65_000);

            expect(mockStepQueue.ensureQueueForEncounter).toHaveBeenCalledTimes(1);
            expect(mockStepQueue.ensureQueueForEncounter).toHaveBeenCalledWith(seededEncounter.encounter);
        });

        it('does not persist anything when the encounter persistence fails', async () => {
            mockEncounterRepo.persist.mockRejectedValueOnce(new Error('db is locked'));
            const seeder = createSeeder();

            await expect(seeder.seed(THERAPIST_UUID, ENCRYPTED_PATH, 65_000)).rejects.toThrow('db is locked');

            expect(mockQueueItemRepo.persist).not.toHaveBeenCalled();
            expect(mockStepQueue.ensureQueueForEncounter).not.toHaveBeenCalled();
        });
    });

    describe('validation', () => {
        it('rejects a therapist uuid that is not a string', async () => {
            const seeder = createSeeder();

            await expect(seeder.seed(42 as never, ENCRYPTED_PATH, 1_000)).rejects.toMatchObject({
                code: 'INVALID_THERAPIST_ID',
            });
            expect(mockEncounterRepo.persist).not.toHaveBeenCalled();
        });

        it('rejects an encrypted path that is not a string', async () => {
            const seeder = createSeeder();

            await expect(seeder.seed(THERAPIST_UUID, null as never, 1_000)).rejects.toMatchObject({
                code: 'INVALID_ENCRYPTED_PATH',
            });
            expect(mockEncounterRepo.persist).not.toHaveBeenCalled();
        });

        it('rejects a non-finite duration', async () => {
            const seeder = createSeeder();

            await expect(seeder.seed(THERAPIST_UUID, ENCRYPTED_PATH, Number.NaN)).rejects.toThrow(FixtureException);
        });

        it('rejects an empty therapist uuid', async () => {
            const seeder = createSeeder();

            await expect(seeder.seed('', ENCRYPTED_PATH, 1_000)).rejects.toThrow(FixtureException);
            expect(mockEncounterRepo.persist).not.toHaveBeenCalled();
        });

        it('rejects an empty encrypted path', async () => {
            const seeder = createSeeder();

            await expect(seeder.seed(THERAPIST_UUID, '', 1_000)).rejects.toThrow(FixtureException);
            expect(mockEncounterRepo.persist).not.toHaveBeenCalled();
        });

        it('rejects a zero duration', async () => {
            const seeder = createSeeder();

            await expect(seeder.seed(THERAPIST_UUID, ENCRYPTED_PATH, 0)).rejects.toThrow(FixtureException);
            expect(mockEncounterRepo.persist).not.toHaveBeenCalled();
        });

        it('rejects a negative duration', async () => {
            const seeder = createSeeder();

            await expect(seeder.seed(THERAPIST_UUID, ENCRYPTED_PATH, -5)).rejects.toThrow(FixtureException);
            expect(mockEncounterRepo.persist).not.toHaveBeenCalled();
        });
    });
});
