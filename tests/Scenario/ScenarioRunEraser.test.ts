jest.mock('@/Core/Container', () => ({
    Container: {
        register: jest.fn(),
        get: jest.fn(() => undefined),
    },
}));

jest.mock('react-native-blob-util', () => ({
    __esModule: true,
    default: { fs: { dirs: { SDCardDir: '' } } },
}));

jest.mock('expo-file-system', () => {
    const actual = jest.requireActual('expo-file-system');
    const paths = new Proxy(actual.Paths as Record<string, unknown>, {
        get(target: Record<string, unknown>, prop: string, receiver: unknown): unknown {
            const override = (globalThis as { __scenarioDocumentUri?: string }).__scenarioDocumentUri;
            if (prop === 'document' && override !== undefined) {
                return { uri: override };
            }

            return Reflect.get(target, prop, receiver);
        },
    });

    return { ...actual, Paths: paths };
});

const mockEntityManager = {
    nativeDelete: jest.fn(async (_entity: unknown, _where: unknown) => 0),
};

jest.mock('@/Database/Database', () => ({
    Database: { getEntityManager: jest.fn(() => mockEntityManager) },
}));

import { File, Paths } from 'expo-file-system';
import type { SqlEntityManager } from '@mikro-orm/sql';
import type { AppLogger } from '@/Core/AppLogger';
import type { DatabaseWriteQueue } from '@/Database/DatabaseWriteQueue';
import type { PipelineLifecycle } from '@/Pipeline';
import type { ScenarioIngestJournal } from '@/Scenario/ScenarioIngestJournal';
import { ScenarioRunEraser } from '@/Scenario/ScenarioRunEraser';

const makeLogger = (): AppLogger =>
    ({ debug: jest.fn(), error: jest.fn(), info: jest.fn(), warn: jest.fn() }) as unknown as AppLogger;

const makeHarness = () => {
    const pipelineLifecycle = { start: jest.fn(), stop: jest.fn(async () => undefined) };
    const writeQueue = {
        run: jest.fn(async (write: (entityManager: SqlEntityManager) => Promise<unknown>) =>
            write(mockEntityManager as unknown as SqlEntityManager),
        ),
    };
    const journal = { clear: jest.fn(async () => undefined) };
    const logger = makeLogger();
    const eraser = new ScenarioRunEraser(
        pipelineLifecycle as unknown as PipelineLifecycle,
        writeQueue as unknown as DatabaseWriteQueue,
        journal as unknown as ScenarioIngestJournal,
        logger,
    );

    return { eraser, pipelineLifecycle, writeQueue, journal, logger };
};

const documentFile = (name: string): File => new File(Paths.document, name);

beforeEach(() => {
    jest.clearAllMocks();
    (globalThis as { __scenarioDocumentUri?: string }).__scenarioDocumentUri = undefined;
    for (const name of ['encounter-1.dat', 'encounter-2.dat', 'scenario-ingested.json', 'keep.txt']) {
        const file = documentFile(name);
        if (file.exists) {
            file.delete();
        }
    }
});

describe('ScenarioRunEraser', () => {
    it('stops the pipeline, wipes the encounters and the journal, then restarts the pipeline', async () => {
        const harness = makeHarness();

        await harness.eraser.erase();

        expect(harness.pipelineLifecycle.stop).toHaveBeenCalledTimes(1);
        expect(harness.pipelineLifecycle.start).toHaveBeenCalledTimes(1);
        expect(harness.writeQueue.run).toHaveBeenCalledTimes(1);
        expect(harness.journal.clear).toHaveBeenCalledTimes(1);
        expect(harness.logger.info).toHaveBeenCalledWith('[ScenarioRunEraser] scenario run erased', {
            nbDeletedAudioFiles: 0,
        });
    });

    it('deletes every encounter entity, children before parents', async () => {
        const harness = makeHarness();

        await harness.eraser.erase();

        const deletedEntities = mockEntityManager.nativeDelete.mock.calls.map(([entity]) => entity);
        expect(deletedEntities).toEqual([...ScenarioRunEraser.ENCOUNTER_ENTITIES]);
    });

    it('erases the encrypted audio and leaves the other documents in place', async () => {
        documentFile('encounter-1.dat').write('sealed');
        documentFile('encounter-2.dat').write('sealed');
        documentFile('keep.txt').write('keep');
        const harness = makeHarness();

        await harness.eraser.erase();

        expect(documentFile('encounter-1.dat').exists).toBe(false);
        expect(documentFile('encounter-2.dat').exists).toBe(false);
        expect(documentFile('keep.txt').exists).toBe(true);
        expect(harness.logger.info).toHaveBeenCalledWith('[ScenarioRunEraser] scenario run erased', {
            nbDeletedAudioFiles: 2,
        });
    });

    it('reports no audio file when the documents directory is missing', async () => {
        (globalThis as { __scenarioDocumentUri?: string }).__scenarioDocumentUri = 'file:///missing/documents/';
        const harness = makeHarness();

        await harness.eraser.erase();

        expect(mockEntityManager.nativeDelete).toHaveBeenCalled();
        expect(harness.logger.info).toHaveBeenCalledWith('[ScenarioRunEraser] scenario run erased', {
            nbDeletedAudioFiles: 0,
        });
    });

    it('restarts the pipeline and rethrows when the deletion fails', async () => {
        mockEntityManager.nativeDelete.mockRejectedValueOnce(new Error('disk busy'));
        const harness = makeHarness();

        await expect(harness.eraser.erase()).rejects.toThrow('disk busy');

        expect(harness.pipelineLifecycle.start).toHaveBeenCalledTimes(1);
        expect(harness.journal.clear).not.toHaveBeenCalled();
    });
});
