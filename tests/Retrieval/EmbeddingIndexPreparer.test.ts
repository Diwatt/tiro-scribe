import type { AppLogger } from '@/Core/AppLogger';
import { Encounter } from '@/Entity/Encounter';
import { SpeechTurn } from '@/Entity/SpeechTurn';
import { SpeakerAttribution } from '@/Entity/Value/SpeakerAttribution';
import { TranscriptChunk } from '@/Entity/TranscriptChunk';
import { Transcription } from '@/Entity/Transcription';
import { InsufficientMemoryException } from '@/Exception';
import { EmbeddingConfig, EmbeddingModel } from '@/InferenceModel';
import type { Downloader } from '@/InferenceModel/Installation/Downloader';
import type { ModelConfigResolver } from '@/InferenceModel/Installation/ModelConfigResolver';
import { TranscriptChunker } from '@/Pipeline/Chunking/TranscriptChunker';
import { TranscriptTurnSplitter } from '@/Pipeline/Chunking/TranscriptTurnSplitter';
import type { ModelCache } from '@/Pipeline/ModelLoading/ModelCache';
import type { SystemDeviceStateReader } from '@/Pipeline';
import { EmbeddingIndexPreparer } from '@/Retrieval';
import { EmbeddingModelAccess } from '@/Retrieval';
import { EncounterTranscriptAccess } from '@/Retrieval';
import { PatientIndexPreparation } from '@/Retrieval';
import type { EncounterRepository } from '@/Repository/EncounterRepository';
import type { TranscriptChunkRepository } from '@/Repository/TranscriptChunkRepository';

const MODEL_NAME = 'paraphrase-multilingual-minilm-l12-v2';
const MODEL_VERSION = '8da4w';
const EMBEDDING_VECTOR = Float32Array.of(0.5, 0.5, 0.5, 0.5);
const WORDS = Array.from({ length: 20 }, () => 'mot').join(' ');

const makeLogger = (): AppLogger =>
    ({ debug: jest.fn(), error: jest.fn(), info: jest.fn(), warn: jest.fn() }) as unknown as AppLogger;

const encounterOf = (uuid: string): Encounter =>
    new Encounter({ therapistId: 'therapist-1', uuid, patientId: 'patient-1' });

const transcriptionOf = (encounterId: string): Transcription =>
    new Transcription({
        encounterId,
        speechTurns: [new SpeechTurn('turn-1', 0, 5_000, WORDS, 0.9, new SpeakerAttribution(SpeechTurn.THERAPIST_SPEAKER_LABEL))],
    });

class FakeEmbeddingModel {
    public readonly config = new EmbeddingConfig(4, MODEL_NAME, MODEL_VERSION, '');
    public readonly embedBatch = jest.fn(async (texts: readonly string[]): Promise<Float32Array[]> =>
        texts.map(() => EMBEDDING_VECTOR),
    );

    public getConfig(): EmbeddingConfig {
        return this.config;
    }

    public getRunner(): { embedBatch: (texts: readonly string[]) => Promise<Float32Array[]> } {
        return { embedBatch: this.embedBatch };
    }
}

interface HarnessOptions {
    encounters?: Encounter[];
    transcriptions?: ReadonlyMap<string, Transcription>;
    currentEncounterIds?: readonly string[];
    isInstalled?: boolean;
    downloadError?: Error;
    loadError?: Error;
    reserveError?: Error;
    modelGetError?: Error;
    hasCurrentErrorForEncounterId?: string;
    persistErrorForEncounterId?: string;
    embedError?: Error;
}

const makeHarness = (options: HarnessOptions = {}) => {
    const logger = makeLogger();
    const encounters = options.encounters ?? [encounterOf('enc-1'), encounterOf('enc-2')];
    const currentEncounterIds = new Set(options.currentEncounterIds ?? []);
    const fakeModel = new FakeEmbeddingModel();
    if (options.embedError !== undefined) {
        fakeModel.embedBatch.mockRejectedValue(options.embedError);
    }
    const order: string[] = [];
    const modelConfigResolver = {
        findInstalled: jest.fn(async () => (options.isInstalled === false ? null : { capability: 'embedding' })),
    };
    const downloader = {
        ensureDownloaded: jest.fn(async () => {
            order.push('ensureDownloaded');
            if (options.downloadError !== undefined) {
                throw options.downloadError;
            }
        }),
    };
    const models = {
        get: jest.fn(() => {
            if (options.modelGetError !== undefined) {
                throw options.modelGetError;
            }

            return fakeModel;
        }),
    };
    const modelCache = {
        freeExcept: jest.fn(async (capabilities: readonly string[]) => {
            order.push(`freeExcept:${capabilities.join(',')}`);
        }),
        load: jest.fn(async () => {
            order.push('load');
            if (options.loadError !== undefined) {
                throw options.loadError;
            }
        }),
        reserve: jest.fn((_owner: string, _capabilities: readonly string[]) => {
            order.push('reserve');
            if (options.reserveError !== undefined) {
                throw options.reserveError;
            }

            return models;
        }),
        releaseReservations: jest.fn(() => {
            order.push('releaseReservations');
        }),
        freeUnreserved: jest.fn(async () => {
            order.push('freeUnreserved');
        }),
    };
    const deviceStateReader = { read: jest.fn(async () => ({ memory: null })) };
    const persistedChunks: TranscriptChunk[] = [];
    const transcriptChunkRepository = {
        hasCurrentModelChunks: jest.fn(async (encounterId: string) => {
            if (options.hasCurrentErrorForEncounterId === encounterId) {
                throw new Error('read failed');
            }

            return currentEncounterIds.has(encounterId);
        }),
        persistBatch: jest.fn(async (chunks: readonly TranscriptChunk[]) => {
            if (options.persistErrorForEncounterId === chunks[0]?.getEncounterId()) {
                throw new Error('write failed');
            }
            persistedChunks.push(...chunks);
        }),
    };
    const transcriptions = options.transcriptions ?? new Map(encounters.map((e) => [e.getUuid(), transcriptionOf(e.getUuid())] as const));
    const encounterRepository = {
        findByPatient: jest.fn(async () => encounters),
        findTranscription: jest.fn(async (encounter: Encounter) => transcriptions.get(encounter.getUuid()) ?? null),
    };
    const preparer = new EmbeddingIndexPreparer(
        new EmbeddingModelAccess(
            downloader as unknown as Downloader,
            modelConfigResolver as unknown as ModelConfigResolver,
            modelCache as unknown as ModelCache,
            deviceStateReader as unknown as SystemDeviceStateReader,
        ),
        new EncounterTranscriptAccess(
            transcriptChunkRepository as unknown as TranscriptChunkRepository,
            encounterRepository as unknown as EncounterRepository,
            new TranscriptChunker(new TranscriptTurnSplitter()),
        ),
        logger,
    );

    return {
        preparer,
        logger,
        order,
        fakeModel,
        modelConfigResolver,
        downloader,
        modelCache,
        models,
        transcriptChunkRepository,
        encounterRepository,
        persistedChunks,
    };
};

const logCalls = (logger: AppLogger): string =>
    JSON.stringify([...Object.values(logger)].flatMap((method) => (method as jest.Mock).mock.calls));

describe('EmbeddingIndexPreparer', () => {
    it('downloads the embedding model when missing, loads it and indexes every missing encounter', async () => {
        const harness = makeHarness({ isInstalled: false });

        const preparation = await harness.preparer.prepare('patient-1');

        expect(preparation).toEqual(new PatientIndexPreparation(true, 2, 2));
        expect(harness.downloader.ensureDownloaded).toHaveBeenCalledWith(EmbeddingModel.CAPABILITY);
        expect(harness.modelCache.freeExcept).toHaveBeenCalledWith([EmbeddingModel.CAPABILITY]);
        expect(harness.modelCache.load).toHaveBeenCalledWith(
            expect.objectContaining({ capabilities: [EmbeddingModel.CAPABILITY] }),
            null,
        );
        expect(harness.modelCache.reserve).toHaveBeenCalledWith(EmbeddingIndexPreparer.RESERVATION_OWNER, [
            EmbeddingModel.CAPABILITY,
        ]);
        expect(harness.order.indexOf('freeExcept:embedding')).toBeLessThan(harness.order.indexOf('load'));
        expect(harness.order.indexOf('load')).toBeLessThan(harness.order.indexOf('reserve'));
        expect(harness.transcriptChunkRepository.persistBatch).toHaveBeenCalledTimes(2);
        expect(harness.persistedChunks).toHaveLength(2);
        expect(harness.persistedChunks[0]?.getEncounterId()).toBe('enc-1');
        expect(harness.persistedChunks[0]?.getModelName()).toBe(MODEL_NAME);
        expect(harness.persistedChunks[0]?.getModelVersion()).toBe(MODEL_VERSION);
        expect(harness.persistedChunks[0]?.getDimension()).toBe(4);
    });

    it('skips the download when the model is installed and keeps already indexed encounters', async () => {
        const harness = makeHarness({ isInstalled: true, currentEncounterIds: ['enc-1', 'enc-2'] });

        const preparation = await harness.preparer.prepare('patient-1');

        expect(preparation).toEqual(new PatientIndexPreparation(true, 2, 2));
        expect(harness.downloader.ensureDownloaded).not.toHaveBeenCalled();
        expect(harness.fakeModel.embedBatch).not.toHaveBeenCalled();
        expect(harness.transcriptChunkRepository.persistBatch).not.toHaveBeenCalled();
    });

    it('counts an encounter without transcription as not indexed', async () => {
        const harness = makeHarness({
            transcriptions: new Map([['enc-1', transcriptionOf('enc-1')]]),
        });

        const preparation = await harness.preparer.prepare('patient-1');

        expect(preparation).toEqual(new PatientIndexPreparation(true, 1, 2));
        expect(harness.transcriptChunkRepository.persistBatch).toHaveBeenCalledTimes(1);
    });

    it('counts an encounter with only blank turns as not indexed', async () => {
        const blank = new Transcription({
            encounterId: 'enc-1',
            speechTurns: [new SpeechTurn('turn-1', 0, 1_000, '   ', 0.9, new SpeakerAttribution(SpeechTurn.THERAPIST_SPEAKER_LABEL))],
        });
        const harness = makeHarness({
            encounters: [encounterOf('enc-1')],
            transcriptions: new Map([['enc-1', blank]]),
        });

        const preparation = await harness.preparer.prepare('patient-1');

        expect(preparation).toEqual(new PatientIndexPreparation(true, 0, 1));
        expect(harness.transcriptChunkRepository.persistBatch).not.toHaveBeenCalled();
    });

    it('continues indexing the next encounter when one embedding fails', async () => {
        const harness = makeHarness({ persistErrorForEncounterId: 'enc-1' });

        const preparation = await harness.preparer.prepare('patient-1');

        expect(preparation).toEqual(new PatientIndexPreparation(true, 1, 2));
        expect(harness.logger.warn).toHaveBeenCalledWith('[EmbeddingIndexPreparer] encounter indexing failed', {
            encounterUuid: 'enc-1',
            message: 'write failed',
        });
    });

    it('continues when the current-chunk check throws for one encounter', async () => {
        const harness = makeHarness({ hasCurrentErrorForEncounterId: 'enc-1' });

        const preparation = await harness.preparer.prepare('patient-1');

        expect(preparation).toEqual(new PatientIndexPreparation(true, 1, 2));
        expect(harness.logger.warn).toHaveBeenCalledWith('[EmbeddingIndexPreparer] encounter indexing failed', {
            encounterUuid: 'enc-1',
            message: 'read failed',
        });
    });

    it('never logs the embedded text', async () => {
        const harness = makeHarness();

        await harness.preparer.prepare('patient-1');

        expect(logCalls(harness.logger)).not.toContain(WORDS);
    });

    it('reports the model unavailable when the download fails', async () => {
        const harness = makeHarness({ isInstalled: false, downloadError: new Error('offline') });

        const preparation = await harness.preparer.prepare('patient-1');

        expect(preparation).toEqual(new PatientIndexPreparation(false, 0, 2));
        expect(harness.modelCache.load).not.toHaveBeenCalled();
        expect(harness.modelCache.reserve).not.toHaveBeenCalled();
    });

    it('reports the model unavailable when the memory gate refuses the load', async () => {
        const harness = makeHarness({ loadError: new InsufficientMemoryException('tight') });

        const preparation = await harness.preparer.prepare('patient-1');

        expect(preparation).toEqual(new PatientIndexPreparation(false, 0, 2));
        expect(harness.modelCache.reserve).not.toHaveBeenCalled();
    });

    it('releases the reservation when reading the model fails after reserving', async () => {
        const harness = makeHarness({ modelGetError: new Error('no model') });

        const preparation = await harness.preparer.prepare('patient-1');

        expect(preparation).toEqual(new PatientIndexPreparation(false, 0, 2));
        expect(harness.modelCache.releaseReservations).toHaveBeenCalledWith(
            EmbeddingIndexPreparer.RESERVATION_OWNER,
        );
        expect(harness.modelCache.freeUnreserved).toHaveBeenCalledTimes(1);
    });

    it('releases the reservation and frees unreserved models', async () => {
        const harness = makeHarness();

        await harness.preparer.releaseModel();

        expect(harness.modelCache.releaseReservations).toHaveBeenCalledWith(
            EmbeddingIndexPreparer.RESERVATION_OWNER,
        );
        expect(harness.modelCache.freeUnreserved).toHaveBeenCalledTimes(1);
    });
});
