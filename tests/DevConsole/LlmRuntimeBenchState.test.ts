import { File, Paths } from 'expo-file-system';
import type { AppLogger } from '@/Core/AppLogger';
import { BenchMetricsWriter } from '@/DevConsole/Benchmark/BenchMetricsWriter';
import { LlmBenchBundleResolver } from '@/DevConsole/Benchmark/LlmBenchBundleResolver';
import { LlmRuntimeBenchState } from '@/DevConsole/State/LlmRuntimeBenchState';
import type { Encounter } from '@/Entity';
import type { DeviceMemoryStatus, DeviceStatus } from 'device-status';
import type { Downloader } from '@/InferenceModel/Installation/Downloader';
import type { ModelArtifactStorage } from '@/InferenceModel/Installation/ModelArtifactStorage';
import type { LlmRunner } from '@/InferenceModel';
import type { Clock, CollatedTranscript, EncounterCollator, ModelCache } from '@/Pipeline';
import { CollatedTurn, Track, TrackMode, TrackSignal, TurnAgreement } from '@/Pipeline';
import type { EncounterRepository } from '@/Repository/EncounterRepository';

jest.mock('@/Core/Container', () => ({
    Container: {
        factory: jest.fn(() => jest.fn()),
        get: jest.fn(() => undefined),
        register: jest.fn(),
    },
}));

jest.mock('expo-file-system', () => jest.requireActual('expo-file-system'));

jest.mock('@/DevConsole/Benchmark/BenchMetricsWriter', () => {
    class FakeBenchMetricsWriter {
        public static readonly instances: FakeBenchMetricsWriter[] = [];

        public readonly flush = jest.fn().mockResolvedValue('flushed');
        public readonly filePath: string;
        public readonly records: Array<{ labels: unknown; metric: string; unit: string; value: number }> = [];
        public readonly runId: string;

        public constructor(runId: string, filePath: string) {
            this.runId = runId;
            this.filePath = filePath;
            FakeBenchMetricsWriter.instances.push(this);
        }

        public record(metric: string, value: number, unit: string, labels: unknown): void {
            this.records.push({ labels, metric, unit, value });
        }
    }

    return { BenchMetricsWriter: FakeBenchMetricsWriter };
});

const PREFILL_STATS = { durationMs: 400, numTokens: 900, tokensPerSecond: 2_250 };

const GENERATION_STATS = {
    durationMs: 200,
    numTokens: 8,
    prefill: PREFILL_STATS,
    tokensPerSecond: 40,
};

const KV_CACHE_STATE = { maxContextLen: 2_048, pos: 908, remainingTokens: 1_140, usageRatio: 0.44 };

type FakeWriter = { flush: jest.Mock; records: Array<{ metric: string; value: number }> };

function getWriter(): FakeWriter {
    const writers = (BenchMetricsWriter as unknown as { instances: FakeWriter[] }).instances;

    return writers[writers.length - 1];
}

function makeLlmRunner(generateChat: jest.Mock): LlmRunner {
    return {
        dispose: jest.fn(),
        generateChat,
        getKvCacheState: jest.fn().mockReturnValue(KV_CACHE_STATE),
        getLoadMs: jest.fn().mockReturnValue(321),
        load: jest.fn().mockResolvedValue(undefined),
        reset: jest.fn(),
    } as unknown as LlmRunner;
}

function makeDeviceStatus(availableBytes: readonly number[]): DeviceStatus {
    const readings = [...availableBytes];

    return {
        getMemoryStatus: jest.fn(async () => ({ availableBytes: readings.shift() ?? 0 }) as DeviceMemoryStatus),
    } as unknown as DeviceStatus;
}

function makeCollatedTranscript(): CollatedTranscript {
    return {
        getCountOf: (agreement: TurnAgreement): number => (agreement === TurnAgreement.Divergent ? 1 : 0),
        locale: 'fr-FR',
        referenceSourceId: 'whisper-large-v3-turbo-int8',
        tracks: [new Track('speech-transcriber', TrackMode.Partial, [])],
        turns: [
            new CollatedTurn(
                't1',
                0,
                1_000,
                'bonjour',
                [],
                [],
                'patient',
                null,
                [new TrackSignal('speech-transcriber', TurnAgreement.Divergent, 1, null)],
            ),
        ],
    } as unknown as CollatedTranscript;
}

function createBench(options: {
    availableBytes?: readonly number[];
    collated?: CollatedTranscript | null;
    encounter?: Encounter | null;
    generate?: jest.Mock;
    downloaderRejects?: boolean;
} = {}): {
    bench: LlmRuntimeBenchState;
    artifactStorage: ModelArtifactStorage;
    clock: Clock;
    collator: EncounterCollator;
    downloader: Downloader;
    llmRunner: LlmRunner;
    logger: AppLogger;
    modelCache: ModelCache;
} {
    const logger = { debug: jest.fn(), error: jest.fn(), info: jest.fn(), warn: jest.fn() } as unknown as AppLogger;
    const clock = { now: jest.fn(() => 0), sleep: jest.fn().mockResolvedValue(undefined) } as unknown as Clock;
    const modelCache = { freeExcept: jest.fn().mockResolvedValue(undefined) } as unknown as ModelCache;
    const downloader = {
        ensureDownloaded: options.downloaderRejects === true
            ? jest.fn().mockRejectedValue(new Error('llm capability missing'))
            : jest.fn().mockResolvedValue({ config: { files: [] } }),
    } as unknown as Downloader;
    const artifactStorage = {
        getArtifact: jest.fn((_config: unknown, role: string) => ({ getUri: () => `/models/${role}` })),
        getUri: jest.fn((_config: unknown, file: { role: string }) => `/models/${file.role}`),
    } as unknown as ModelArtifactStorage;
    const encounterRepository = {
        findLatest: jest.fn().mockResolvedValue(
            options.encounter === undefined
                ? options.collated == null
                    ? null
                    : ({} as Encounter)
                : options.encounter,
        ),
    } as unknown as EncounterRepository;
    const collator = {
        collate: jest.fn().mockResolvedValue(options.collated === undefined ? null : options.collated),
    } as unknown as EncounterCollator;
    const defaultGenerate = jest.fn((_prompt: string, _config: unknown, onToken?: (token: string) => void) => {
        onToken?.('ok');

        return GENERATION_STATS;
    });
    const llmRunner = makeLlmRunner(options.generate ?? defaultGenerate);
    const createLlmRunner = jest.fn(() => llmRunner);
    const bench = new LlmRuntimeBenchState(
        clock,
        makeDeviceStatus(options.availableBytes ?? [1_000, 900, 800, 700, 600, 950, 990, 990, 990]),
        modelCache,
        new LlmBenchBundleResolver(downloader, artifactStorage),
        encounterRepository,
        collator,
        createLlmRunner,
        logger,
    );

    return { artifactStorage, bench, clock, collator, downloader, llmRunner, logger, modelCache };
}

function seedLocalBundle(): void {
    for (const fileName of [
        LlmBenchBundleResolver.MODEL_FILE_NAME,
        LlmBenchBundleResolver.TOKENIZER_FILE_NAME,
        LlmBenchBundleResolver.TOKENIZER_CONFIG_FILE_NAME,
    ]) {
        const file = new File(`${Paths.document.uri}${LlmBenchBundleResolver.LOCAL_DIRECTORY}/${fileName}`);
        file.parentDirectory.create({ intermediates: true, idempotent: true });
        file.write('');
    }
}

function removeLocalBundle(): void {
    for (const fileName of [
        LlmBenchBundleResolver.MODEL_FILE_NAME,
        LlmBenchBundleResolver.TOKENIZER_FILE_NAME,
        LlmBenchBundleResolver.TOKENIZER_CONFIG_FILE_NAME,
    ]) {
        const file = new File(`${Paths.document.uri}${LlmBenchBundleResolver.LOCAL_DIRECTORY}/${fileName}`);
        if (file.exists) {
            file.delete();
        }
    }
}

describe(LlmRuntimeBenchState, () => {
    beforeEach(() => {
        (BenchMetricsWriter as unknown as { instances: FakeWriter[] }).instances = [];
        removeLocalBundle();
    });

    afterEach(() => {
        removeLocalBundle();
    });

    it('runs the three prompts on the local bundle and records their metrics', async () => {
        seedLocalBundle();
        const { artifactStorage, bench, downloader, llmRunner } = createBench({ collated: makeCollatedTranscript() });

        await bench.run();

        expect(llmRunner.load).toHaveBeenCalledWith(
            expect.objectContaining({
                modelPath: `${Paths.document.uri.replace('file://', '')}${LlmBenchBundleResolver.LOCAL_DIRECTORY}/${LlmBenchBundleResolver.MODEL_FILE_NAME}`,
                tokenizerConfigPath: `${Paths.document.uri.replace('file://', '')}${LlmBenchBundleResolver.LOCAL_DIRECTORY}/${LlmBenchBundleResolver.TOKENIZER_CONFIG_FILE_NAME}`,
                tokenizerPath: `${Paths.document.uri.replace('file://', '')}${LlmBenchBundleResolver.LOCAL_DIRECTORY}/${LlmBenchBundleResolver.TOKENIZER_FILE_NAME}`,
            }),
        );
        expect(llmRunner.generateChat).toHaveBeenCalledTimes(3);
        expect(llmRunner.dispose).toHaveBeenCalledTimes(1);
        expect(downloader.ensureDownloaded).not.toHaveBeenCalled();
        expect(artifactStorage.getArtifact).not.toHaveBeenCalled();
        expect(bench.error.get()).toBeNull();
        expect(bench.isRunning.get()).toBe(false);
        expect(bench.report.get()).toContain('local bundle');
        const metrics = getWriter().records.map((record) => record.metric);
        expect(metrics).toContain('load_ms');
        expect(metrics).toContain('prompt_chars');
        expect(metrics).toContain('prefill_tok_s');
        expect(metrics).toContain('decode_tok_s');
        expect(metrics).toContain('ttft_ms');
        expect(metrics).toContain('kv_max_context_len');
        expect(metrics).toContain('available_bytes_after_dispose');
        expect(metrics).toContain('used_bytes_after_settle');
        expect(metrics).not.toContain('prompt_failed');
        expect(getWriter().flush).toHaveBeenCalledTimes(1);
        expect(bench.report.get()).toContain('"ok"');
        expect(llmRunner.generateChat).toHaveBeenCalledWith(
            expect.any(String),
            expect.objectContaining({ enableThinking: false, maxNewTokens: LlmRuntimeBenchState.MAX_NEW_TOKENS }),
            expect.any(Function),
        );
    });

    it('writes the synthetic prompts\' generations, never the encounter delta', async () => {
        seedLocalBundle();
        const { bench } = createBench({ collated: makeCollatedTranscript() });

        await bench.run();

        const outputsPath = bench.outputsPath.get();
        expect(outputsPath).not.toBeNull();
        const lines = (await new File(`file://${outputsPath}`).text()).trim().split('\n');
        const outputs = lines.map((line) => JSON.parse(line) as { prompt: string; text: string });
        expect(outputs.map((output) => output.prompt)).toEqual(['short', 'long']);
        expect(outputs.every((output) => output.text === 'ok')).toBe(true);
    });

    it('keeps the real collation delta out of the long synthetic prompt', async () => {
        seedLocalBundle();
        const { bench, llmRunner } = createBench({ collated: makeCollatedTranscript() });

        await bench.run();

        const prompts = (llmRunner.generateChat as jest.Mock).mock.calls.map((call) => call[0] as string);
        expect(prompts[1]).toContain('collation');
        expect(prompts[2]).not.toContain('collation');
    });

    it('writes no output file when the only synthetic prompts failed', async () => {
        seedLocalBundle();
        const generate = jest.fn().mockImplementation(() => {
            throw new Error('kv cache full');
        });
        const { bench } = createBench({ collated: makeCollatedTranscript(), generate });

        await bench.run();

        expect(bench.outputsPath.get()).toBeNull();
    });

    it('omits the TTFT when the runner emits no token', async () => {
        seedLocalBundle();
        const { bench } = createBench({ generate: jest.fn().mockReturnValue(GENERATION_STATS) });

        await bench.run();

        expect(getWriter().records.map((record) => record.metric)).not.toContain('ttft_ms');
    });

    it('falls back to the catalogue bundle when the local folder is absent', async () => {
        const { artifactStorage, bench, downloader, llmRunner } = createBench();

        await bench.run();

        expect(downloader.ensureDownloaded).toHaveBeenCalledWith('llm');
        expect(artifactStorage.getArtifact).toHaveBeenCalledWith(expect.anything(), 'model');
        expect(artifactStorage.getArtifact).toHaveBeenCalledWith(expect.anything(), 'tokenizer');
        expect(llmRunner.load).toHaveBeenCalledWith(
            expect.objectContaining({ modelPath: '/models/model', tokenizerPath: '/models/tokenizer' }),
        );
        expect(bench.report.get()).toContain('catalog bundle');
    });

    it('skips the delta prompt when no encounter exists', async () => {
        seedLocalBundle();
        const { bench, llmRunner } = createBench();

        await bench.run();

        expect(llmRunner.generateChat).toHaveBeenCalledTimes(2);
        expect(bench.report.get()).not.toContain('delta');
    });

    it('keeps the other prompts running when one fails', async () => {
        seedLocalBundle();
        const generate = jest
            .fn()
            .mockImplementationOnce(() => {
                throw new Error('context window exceeded');
            })
            .mockReturnValue(GENERATION_STATS);
        const { bench, llmRunner } = createBench({ collated: makeCollatedTranscript(), generate });

        await bench.run();

        expect(llmRunner.generateChat).toHaveBeenCalledTimes(3);
        expect(bench.error.get()).toBeNull();
        expect(bench.report.get()).toContain('failed');
        expect(getWriter().records.some((record) => record.metric === 'prompt_failed')).toBe(true);
    });

    it('reports a prompt failure as the run error when every prompt fails', async () => {
        seedLocalBundle();
        const generate = jest.fn().mockImplementation(() => {
            throw new Error('kv cache full');
        });
        const { bench } = createBench({ collated: makeCollatedTranscript(), generate });

        await bench.run();

        expect(bench.error.get()).toContain('kv cache full');
        expect(bench.report.get()).toBeNull();
    });

    it('lands the bundle resolution failure in the state without throwing', async () => {
        const { bench, llmRunner, modelCache } = createBench({ downloaderRejects: true });

        await expect(bench.run()).resolves.toBeUndefined();

        expect(bench.error.get()).toContain('llm capability missing');
        expect(bench.isRunning.get()).toBe(false);
        expect(llmRunner.load).not.toHaveBeenCalled();
        expect(modelCache.freeExcept).toHaveBeenCalledTimes(2);
    });

    it('frees the resident models before load and after dispose', async () => {
        seedLocalBundle();
        const { bench, modelCache, clock } = createBench();

        await bench.run();

        expect(modelCache.freeExcept).toHaveBeenCalledTimes(2);
        expect(modelCache.freeExcept).toHaveBeenCalledWith([]);
        expect(clock.sleep).toHaveBeenCalledWith(LlmRuntimeBenchState.SETTLE_DELAY_MS);
    });

    it('refuses a second run while one is in progress', async () => {
        seedLocalBundle();
        const { bench, llmRunner } = createBench();
        bench.isRunning.set(true);

        await bench.run();

        expect(llmRunner.load).not.toHaveBeenCalled();
        expect(bench.isRunning.get()).toBe(true);
    });

    it('exposes the local bundle folder when its two files are on disk', () => {
        seedLocalBundle();
        const { bench } = createBench();

        bench.refreshLocalBundle();

        expect(bench.localBundlePath.get()).toContain(LlmBenchBundleResolver.MODEL_FILE_NAME);
    });

    it('exposes no local bundle when a file is missing', () => {
        const { bench } = createBench();

        bench.refreshLocalBundle();

        expect(bench.localBundlePath.get()).toBeNull();
    });
});
