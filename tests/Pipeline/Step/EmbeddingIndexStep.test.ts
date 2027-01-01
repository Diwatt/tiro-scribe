import type { AppLogger } from '@/Core/AppLogger';
import { Encounter } from '@/Entity/Encounter';
import { SpeechTurn } from '@/Entity/SpeechTurn';
import { SpeakerAttribution } from '@/Entity/Value/SpeakerAttribution';
import { TranscriptChunk } from '@/Entity/TranscriptChunk';
import { Transcription } from '@/Entity/Transcription';
import { EmbeddingConfig, EmbeddingModel } from '@/InferenceModel';
import type { ModelConfigResolver } from '@/InferenceModel';
import { TranscriptChunker } from '@/Pipeline/Chunking/TranscriptChunker';
import { TranscriptTurnSplitter } from '@/Pipeline/Chunking/TranscriptTurnSplitter';
import type { ModelCache } from '@/Pipeline/ModelLoading/ModelCache';
import { ReservedModelCollection } from '@/Pipeline/ModelLoading/Value/ReservedModelCollection';
import { EmbeddingIndexStep } from '@/Pipeline/Step/EmbeddingIndexStep';
import { ComputeTarget, ExecutionBackend } from '@/Pipeline/Throttle/Value/ComputeTarget';
import type { EncounterRepository } from '@/Repository/EncounterRepository';
import type { TranscriptChunkRepository } from '@/Repository/TranscriptChunkRepository';

const TARGET = new ComputeTarget(ExecutionBackend.Cpu, ComputeTarget.DEFAULT_THREADS);
const EMBEDDING_VECTOR = Float32Array.of(0.5, 0.5, 0.5, 0.5);
const MODEL_NAME = 'paraphrase-multilingual-minilm-l12-v2';
const MODEL_VERSION = '8da4w';

const wordsOf = (nbWords: number, word = 'mot'): string => Array.from({ length: nbWords }, () => word).join(' ');

const makeLogger = (): AppLogger =>
    ({ debug: jest.fn(), error: jest.fn(), info: jest.fn(), warn: jest.fn() }) as unknown as AppLogger;

const makeEncounter = (): Encounter =>
    new Encounter({ therapistId: 'therapist-1', uuid: 'encounter-1', languageTag: 'fr' });

const makeTranscription = (turns: readonly SpeechTurn[]): Transcription =>
    new Transcription({ encounterId: 'encounter-1', speechTurns: [...turns] });

const makeTurns = (): SpeechTurn[] => [
    new SpeechTurn('turn-1', 0, 5_000, wordsOf(20, 'therapeute'), 0.9, new SpeakerAttribution(SpeechTurn.THERAPIST_SPEAKER_LABEL)),
    new SpeechTurn('turn-2', 5_000, 10_000, wordsOf(20, 'patient'), 0.9, new SpeakerAttribution('patient')),
];

class FakeChunkRepository {
    public readonly chunks: TranscriptChunk[] = [];
    public hasCurrentModelChunks = jest.fn(async (): Promise<boolean> => false);
    public persistBatch = jest.fn(async (chunks: readonly TranscriptChunk[]): Promise<void> => {
        this.chunks.push(...chunks);
    });
    public deleteForEncounter = jest.fn(async (): Promise<void> => {});
}

class FakeEmbeddingRunner {
    public readonly embeddedTexts: string[] = [];
    public embedBatch = jest.fn(async (texts: readonly string[]): Promise<Float32Array[]> => {
        this.embeddedTexts.push(...texts);

        return texts.map(() => EMBEDDING_VECTOR);
    });
}

class FakeEmbeddingModel {
    public readonly config = new EmbeddingConfig(4, MODEL_NAME, MODEL_VERSION, '');
    public readonly runner = new FakeEmbeddingRunner();

    public getConfig(): EmbeddingConfig {
        return this.config;
    }

    public getRunner(): FakeEmbeddingRunner {
        return this.runner;
    }
}

const makeRepository = (
    transcription: Transcription | null,
    encounter: Encounter | null = makeEncounter(),
): EncounterRepository =>
    ({
        findOne: jest.fn(async (): Promise<Encounter | null> => encounter),
        findTranscription: jest.fn(async (): Promise<Transcription | null> => transcription),
    }) as unknown as EncounterRepository;

const makeResolver = (isInstalled: boolean): ModelConfigResolver =>
    ({
        isInstalled: jest.fn(async (): Promise<boolean> => isInstalled),
        findInstalled: jest.fn(async () =>
            isInstalled ? { capability: 'embedding', id: MODEL_NAME, version: MODEL_VERSION } : null,
        ),
    }) as unknown as ModelConfigResolver;

const makeModelCache = (order: string[] = []): ModelCache =>
    ({
        freeExcept: jest.fn(async (): Promise<void> => {
            order.push('freeExcept');
        }),
    }) as unknown as ModelCache;

const makeStep = (
    chunkRepository: FakeChunkRepository,
    encounterRepository: EncounterRepository,
    resolver: ModelConfigResolver,
    modelCache: ModelCache,
    logger: AppLogger = makeLogger(),
): EmbeddingIndexStep =>
    new EmbeddingIndexStep(
        new TranscriptChunker(new TranscriptTurnSplitter()),
        chunkRepository as unknown as TranscriptChunkRepository,
        encounterRepository,
        resolver,
        modelCache,
        logger,
    );

const makeModels = (model: FakeEmbeddingModel): ReservedModelCollection =>
    ReservedModelCollection.create(new Map([[EmbeddingModel.CAPABILITY, model]]));

describe(EmbeddingIndexStep, () => {
    it('declares no audio requirement and depends on the speaker attribution', () => {
        const step = makeStep(
            new FakeChunkRepository(),
            makeRepository(makeTranscription(makeTurns())),
            makeResolver(true),
            makeModelCache(),
        );

        expect(step.isAudioRequired).toBe(false);
        expect(step.dependsOn).toEqual(['speaker-attribution']);
        expect(step.requirements.capabilities).toEqual([EmbeddingModel.CAPABILITY]);
    });

    it('answers readiness from the local entry and never asks the network', async () => {
        const resolver = makeResolver(true);
        const step = makeStep(
            new FakeChunkRepository(),
            makeRepository(makeTranscription(makeTurns())),
            resolver,
            makeModelCache(),
        );

        expect(await step.isJobReady('encounter-1', 0)).toBe(true);
        expect(resolver.isInstalled as unknown as jest.Mock).not.toHaveBeenCalled();
        expect(resolver.findInstalled as unknown as jest.Mock).toHaveBeenCalledWith(EmbeddingModel.CAPABILITY);
    });

    it('is ready at cursor zero only when the turns exist and the embedding model is installed', async () => {
        const withTurns = makeTranscription(makeTurns());
        const ready = makeStep(
            new FakeChunkRepository(),
            makeRepository(withTurns),
            makeResolver(true),
            makeModelCache(),
        );

        expect(await ready.isJobReady('encounter-1', 0)).toBe(true);
        expect(await ready.isJobReady('encounter-1', 1)).toBe(false);
        expect(
            await makeStep(
                new FakeChunkRepository(),
                makeRepository(withTurns),
                makeResolver(false),
                makeModelCache(),
            ).isJobReady('encounter-1', 0),
        ).toBe(false);
        expect(
            await makeStep(
                new FakeChunkRepository(),
                makeRepository(makeTranscription([])),
                makeResolver(true),
                makeModelCache(),
            ).isJobReady('encounter-1', 0),
        ).toBe(false);
        expect(
            await makeStep(
                new FakeChunkRepository(),
                makeRepository(null),
                makeResolver(true),
                makeModelCache(),
            ).isJobReady('encounter-1', 0),
        ).toBe(false);
        expect(
            await makeStep(
                new FakeChunkRepository(),
                makeRepository(withTurns, null),
                makeResolver(true),
                makeModelCache(),
            ).isJobReady('encounter-1', 0),
        ).toBe(false);
    });

    it('reports persisted output only for the installed model identity', async () => {
        const chunkRepository = new FakeChunkRepository();
        const withModel = makeStep(
            chunkRepository,
            makeRepository(makeTranscription(makeTurns())),
            makeResolver(true),
            makeModelCache(),
        );
        chunkRepository.hasCurrentModelChunks.mockResolvedValueOnce(true);
        const withoutModel = makeStep(
            chunkRepository,
            makeRepository(makeTranscription(makeTurns())),
            makeResolver(false),
            makeModelCache(),
        );

        expect(await withModel.hasPersistedOutput('encounter-1')).toBe(true);
        expect(chunkRepository.hasCurrentModelChunks).toHaveBeenCalledWith('encounter-1', MODEL_NAME, MODEL_VERSION);
        expect(await withoutModel.hasPersistedOutput('encounter-1')).toBe(false);
    });

    it('reads the persisted cursor as one once current chunks exist', async () => {
        const chunkRepository = new FakeChunkRepository();
        chunkRepository.hasCurrentModelChunks.mockResolvedValue(true);
        const step = makeStep(
            chunkRepository,
            makeRepository(makeTranscription(makeTurns())),
            makeResolver(true),
            makeModelCache(),
        );

        expect(await step.getPersistedCursor(makeEncounter())).toBe(1);
    });

    it('embeds the chunks under the embedding-only model and persists them', async () => {
        const order: string[] = [];
        const chunkRepository = new FakeChunkRepository();
        const encounterRepository = makeRepository(makeTranscription(makeTurns()));
        const resolver = makeResolver(true);
        const model = new FakeEmbeddingModel();
        const step = makeStep(chunkRepository, encounterRepository, resolver, makeModelCache(order));
        model.runner.embedBatch.mockImplementation(async (texts: readonly string[]): Promise<Float32Array[]> => {
            order.push('embedBatch');
            model.runner.embeddedTexts.push(...texts);

            return texts.map(() => EMBEDDING_VECTOR);
        });

        const cursor = await step.runJob('encounter-1', 0, TARGET, makeModels(model), new AbortController().signal);

        expect(cursor).toBe(1);
        expect(order).toEqual(['freeExcept', 'embedBatch']);
        expect(model.runner.embedBatch).toHaveBeenCalledTimes(1);
        expect(chunkRepository.persistBatch).toHaveBeenCalledTimes(1);
        expect(chunkRepository.chunks).toHaveLength(2);
        const [therapistChunk, patientChunk] = chunkRepository.chunks as [TranscriptChunk, TranscriptChunk];
        expect(therapistChunk.getSpeakerLabel()).toBe(SpeechTurn.THERAPIST_SPEAKER_LABEL);
        expect(therapistChunk.getStartMs()).toBe(0);
        expect(therapistChunk.getEndMs()).toBe(5_000);
        expect(therapistChunk.getModelName()).toBe(MODEL_NAME);
        expect(therapistChunk.getModelVersion()).toBe(MODEL_VERSION);
        expect(therapistChunk.getDimension()).toBe(4);
        expect(Array.from(therapistChunk.getEmbedding())).toEqual(Array.from(EMBEDDING_VECTOR));
        expect(patientChunk.getSpeakerLabel()).toBe('patient');
        expect(patientChunk.getSpeechTurnStartIndex()).toBe(1);
    });

    it('never logs chunk text, query or vector', async () => {
        const logger = makeLogger();
        const model = new FakeEmbeddingModel();
        const step = makeStep(
            new FakeChunkRepository(),
            makeRepository(makeTranscription(makeTurns())),
            makeResolver(true),
            makeModelCache(),
            logger,
        );

        await step.runJob('encounter-1', 0, TARGET, makeModels(model), new AbortController().signal);

        const logged = JSON.stringify((logger.debug as jest.Mock).mock.calls);
        expect(logged.includes('therapeute')).toBe(false);
        expect(logged.includes('patient ')).toBe(false);
        expect(logged.includes('0.5')).toBe(false);
    });

    it('skips immediately when the current model already indexed the encounter', async () => {
        const chunkRepository = new FakeChunkRepository();
        chunkRepository.hasCurrentModelChunks.mockResolvedValue(true);
        const model = new FakeEmbeddingModel();
        const modelCache = makeModelCache();
        const step = makeStep(
            chunkRepository,
            makeRepository(makeTranscription(makeTurns())),
            makeResolver(true),
            modelCache,
        );

        const cursor = await step.runJob('encounter-1', 0, TARGET, makeModels(model), new AbortController().signal);

        expect(cursor).toBe(1);
        expect(model.runner.embedBatch).not.toHaveBeenCalled();
        expect(modelCache.freeExcept).not.toHaveBeenCalled();
        expect(chunkRepository.persistBatch).not.toHaveBeenCalled();
    });

    it('persists nothing when the job is aborted before starting', async () => {
        const chunkRepository = new FakeChunkRepository();
        const model = new FakeEmbeddingModel();
        const controller = new AbortController();
        controller.abort();
        const step = makeStep(
            chunkRepository,
            makeRepository(makeTranscription(makeTurns())),
            makeResolver(true),
            makeModelCache(),
        );

        const cursor = await step.runJob('encounter-1', 0, TARGET, makeModels(model), controller.signal);

        expect(cursor).toBe(0);
        expect(model.runner.embedBatch).not.toHaveBeenCalled();
        expect(chunkRepository.persistBatch).not.toHaveBeenCalled();
    });

    it('persists nothing when the signal aborts during the embedding batch', async () => {
        const chunkRepository = new FakeChunkRepository();
        const model = new FakeEmbeddingModel();
        const controller = new AbortController();
        model.runner.embedBatch.mockImplementation(async (texts: readonly string[]): Promise<Float32Array[]> => {
            controller.abort();

            return texts.map(() => EMBEDDING_VECTOR);
        });
        const step = makeStep(
            chunkRepository,
            makeRepository(makeTranscription(makeTurns())),
            makeResolver(true),
            makeModelCache(),
        );

        const cursor = await step.runJob('encounter-1', 0, TARGET, makeModels(model), controller.signal);

        expect(cursor).toBe(0);
        expect(chunkRepository.persistBatch).not.toHaveBeenCalled();
    });

    it('completes the job when the transcription vanished or holds no indexable turn', async () => {
        const chunkRepository = new FakeChunkRepository();
        const model = new FakeEmbeddingModel();
        const withoutTranscription = makeStep(
            chunkRepository,
            makeRepository(null),
            makeResolver(true),
            makeModelCache(),
        );
        const shortTurns = makeStep(
            chunkRepository,
            makeRepository(
                makeTranscription([new SpeechTurn('turn-1', 0, 1_000, 'Oui.', 0.9, new SpeakerAttribution('patient'))]),
            ),
            makeResolver(true),
            makeModelCache(),
        );

        expect(
            await withoutTranscription.runJob(
                'encounter-1',
                0,
                TARGET,
                makeModels(model),
                new AbortController().signal,
            ),
        ).toBe(1);
        expect(
            await shortTurns.runJob('encounter-1', 0, TARGET, makeModels(model), new AbortController().signal),
        ).toBe(1);
        expect(model.runner.embedBatch).not.toHaveBeenCalled();
        expect(chunkRepository.persistBatch).not.toHaveBeenCalled();
    });

    it('clears the encounter chunks on an invalidation', async () => {
        const chunkRepository = new FakeChunkRepository();
        const step = makeStep(
            chunkRepository,
            makeRepository(makeTranscription(makeTurns())),
            makeResolver(true),
            makeModelCache(),
        );

        await step.clearOutput('encounter-1');

        expect(chunkRepository.deleteForEncounter).toHaveBeenCalledWith('encounter-1');
    });
});
