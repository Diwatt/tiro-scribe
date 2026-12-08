import { OnDeviceSpeechBenchState } from '@/DevConsole/State/OnDeviceSpeechBenchState';
import {
    type OnDeviceSpeech,
    type SpeechStatement,
    SpeechAssetStatus,
    SpeechAvailability,
    SpeechErrorCode,
    SpeechException,
    SpeechStatement as SpeechStatementClass,
    SpeechWord,
} from 'on-device-speech';

jest.mock('expo-file-system', () => {
    const presentFiles = new Set<string>();
    const writes: Array<{ uri: string; content: string }> = [];
    class MockFile {
        public readonly uri: string;

        public constructor(uri: string) {
            this.uri = uri;
        }

        public get exists(): boolean {
            return presentFiles.has(this.uri);
        }

        public get parentDirectory(): { create: () => void } {
            return { create: () => undefined };
        }

        public async write(content: string): Promise<void> {
            writes.push({ uri: this.uri, content });
        }
    }

    return { File: MockFile, Paths: { document: { uri: 'file:///data/files/' } }, presentFiles, writes };
});

jest.mock('expo-network', () => ({
    getNetworkStateAsync: jest.fn().mockResolvedValue({ isConnected: false, isInternetReachable: false }),
}));

jest.mock('@/DevConsole/Benchmark/BenchMetricsWriter', () => {
    class FakeBenchMetricsWriter {
        public static readonly instances: FakeBenchMetricsWriter[] = [];
        public readonly records: Array<{ metric: string; value: number }> = [];
        public readonly runId: string;

        public constructor(runId: string) {
            this.runId = runId;
            FakeBenchMetricsWriter.instances.push(this);
        }

        public record(metric: string, value: number): void {
            this.records.push({ metric, value });
        }

        public async flush(): Promise<string> {
            return `fake flush ${this.runId}`;
        }
    }

    return { BenchMetricsWriter: FakeBenchMetricsWriter };
});

const FakeWriter = jest.requireMock('@/DevConsole/Benchmark/BenchMetricsWriter').BenchMetricsWriter as {
    instances: Array<{ records: Array<{ metric: string; value: number }> }>;
};

const presentFiles = jest.requireMock('expo-file-system').presentFiles as Set<string>;
const writes = jest.requireMock('expo-file-system').writes as Array<{ uri: string; content: string }>;
const FIXTURE_URI = 'file:///data/files/podcast_16k.wav';

const makeLogger = (): { debug: jest.Mock; info: jest.Mock; error: jest.Mock } => ({
    debug: jest.fn(),
    info: jest.fn(),
    error: jest.fn(),
});

class FakeOnDeviceSpeech {
    public readonly getAvailability = jest
        .fn()
        .mockResolvedValue(new SpeechAvailability(true, SpeechAssetStatus.Installed, ['fr-FR'], [], ['fr-FR']));
    public readonly onPartial = jest.fn().mockResolvedValue({ remove: jest.fn() });
    public readonly onStatement = jest.fn().mockResolvedValue({ remove: jest.fn() });
    public readonly requestLanguageAssets = jest.fn().mockResolvedValue(SpeechAssetStatus.Installed);
    public readonly stop = jest.fn().mockResolvedValue(undefined);
    public readonly transcribe = jest.fn().mockResolvedValue(undefined);
}

const makeState = (facade: FakeOnDeviceSpeech): OnDeviceSpeechBenchState =>
    new OnDeviceSpeechBenchState(
        facade as unknown as OnDeviceSpeech,
        { getSnapshot: jest.fn().mockResolvedValue({ level: 0 }) } as never,
        makeLogger() as never,
    );

describe(OnDeviceSpeechBenchState, () => {
    beforeEach(() => {
        presentFiles.clear();
        writes.length = 0;
        (FakeWriter.instances as Array<unknown>).length = 0;
    });

    it('defaults to the podcast fixture in French with the transcription engine', () => {
        const state = makeState(new FakeOnDeviceSpeech());

        expect(state.wavFileName.get()).toBe('podcast_16k.wav');
        expect(state.locale.get()).toBe('fr-FR');
        expect(state.isDictationEngine.get()).toBe(false);
        expect(state.isSegmentedSession.get()).toBe(true);
        expect(state.isPacedRealTime.get()).toBe(false);
    });

    it('refuses a fixture missing from the device and starts nothing', async () => {
        const facade = new FakeOnDeviceSpeech();
        const state = makeState(facade);

        await expect(state.run()).rejects.toMatchObject({ code: 'FIXTURE_NOT_FOUND' });

        expect(facade.transcribe).not.toHaveBeenCalled();
        expect(state.error.get()).toContain('podcast_16k.wav');
    });

    it('refuses to run when the language pack is not installed', async () => {
        presentFiles.add(FIXTURE_URI);
        const facade = new FakeOnDeviceSpeech();
        facade.getAvailability.mockResolvedValue(new SpeechAvailability(true, SpeechAssetStatus.Supported, [], [], ['fr-FR']));
        const state = makeState(facade);

        await expect(state.run()).rejects.toMatchObject({ code: 'ASSET_NOT_INSTALLED' });

        expect(facade.transcribe).not.toHaveBeenCalled();
        expect(state.isRunning.get()).toBe(false);
    });

    it('runs one session, exports the transcript and records the run metrics', async () => {
        presentFiles.add(FIXTURE_URI);
        const facade = new FakeOnDeviceSpeech();
        const removeStatements = jest.fn();
        const removePartials = jest.fn();
        let statementListener: ((statement: SpeechStatement) => void) | null = null;
        facade.onStatement.mockImplementation((listener: (statement: SpeechStatement) => void) => {
            statementListener = listener;

            return Promise.resolve({ remove: removeStatements });
        });
        facade.onPartial.mockImplementation(() => Promise.resolve({ remove: removePartials }));
        facade.transcribe.mockImplementation(async () => {
            statementListener?.(
                new SpeechStatementClass('bonjour', 0, 500, [new SpeechWord('bonjour', 0, 500, 0.9)]),
            );
        });
        const state = makeState(facade);

        await state.run();

        expect(facade.transcribe).toHaveBeenCalledWith(
            '/data/files/podcast_16k.wav',
            'fr-FR',
            expect.objectContaining({ engine: 'speech-transcriber', segmentedSession: true }),
        );
        expect(state.report.get()).toContain('1 statements · 1 words');
        expect(state.isRunning.get()).toBe(false);
        expect(removeStatements).toHaveBeenCalledTimes(1);
        expect(removePartials).toHaveBeenCalledTimes(1);
        expect(writes.some((entry) => entry.uri.includes('on-device-speech-transcript.jsonl'))).toBe(true);
        const writer = FakeWriter.instances[0] as { records: Array<{ metric: string; value: number }> };
        expect(writer.records.some((entry) => entry.metric === 'nb_statements' && entry.value === 1)).toBe(true);
        expect(writer.records.some((entry) => entry.metric === 'network_reachable_after' && entry.value === 0)).toBe(true);
    });

    it('rejects the run when the transcription fails', async () => {
        presentFiles.add(FIXTURE_URI);
        const facade = new FakeOnDeviceSpeech();
        facade.transcribe.mockRejectedValue(new SpeechException('The engine failed', SpeechErrorCode.EngineFailed));
        const state = makeState(facade);

        await expect(state.run()).rejects.toMatchObject({ code: 'ENGINE_FAILED' });

        expect(state.error.get()).toContain('The engine failed');
        expect(state.isLoading.get()).toBe(false);
        expect(state.isRunning.get()).toBe(false);
    });

    it('unlocks the card when a subscription removal throws', async () => {
        presentFiles.add(FIXTURE_URI);
        const facade = new FakeOnDeviceSpeech();
        facade.transcribe.mockRejectedValue(new SpeechException('The engine failed', SpeechErrorCode.EngineFailed));
        facade.onStatement.mockResolvedValue({
            remove: () => {
                throw new Error('already removed');
            },
        });
        const state = makeState(facade);

        await expect(state.run()).rejects.toThrow('already removed');

        expect(state.isLoading.get()).toBe(false);
        expect(state.isRunning.get()).toBe(false);
    });
});
