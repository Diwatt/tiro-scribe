import { AppLogger } from '@/Core/AppLogger';
import { AsrEngineIdentity, AsrTranscriptionOptions, AsrTranscription, SpeechSegment } from '@/InferenceModel/Asr';
import { AsrTranscriptionReport } from '@/InferenceModel/Asr';
import { AudioSegmentExtractor } from '@/DevConsole/Ingest/AudioSegmentExtractor';
import { WhisperEngine } from '@/InferenceModel/Asr';
import { WhisperFreeDecodeBenchmark } from '@/DevConsole/State/WhisperFreeDecodeBenchmark';
import { PcmSampleConverter } from '@/Math';

const mockConverter = new PcmSampleConverter();
const mockConverterToken = PcmSampleConverter;

jest.mock('@/Core/Container', () => ({
    Container: {
        register: jest.fn(),
        get: jest.fn((token: unknown) => (token === mockConverterToken ? mockConverter : undefined)),
    },
}));

jest.mock('secure-recorder', () => ({
    SecureRecorder: {
        encryptBytes: jest.fn().mockResolvedValue('/cache/bench_decrypt_probe.dat'),
        openDecryptedStream: jest.fn().mockResolvedValue({
            readNext: jest.fn().mockResolvedValue({ data: new Uint8Array(16), isLast: true }),
            close: jest.fn().mockResolvedValue(undefined),
        }),
    },
}));

// The gate's global mock replaces the whole module: restore the real one so the
// class-based API runs against jest-expo's in-memory filesystem.
jest.mock('expo-file-system', () => jest.requireActual('expo-file-system'));

import { File } from 'expo-file-system';

const ARCHIVE_PATH = 'file:///Documents/free_decode_v3_results.json';
const WINDOW_DIRECTORY = '/Documents/';

const MANIFEST_JSON = JSON.stringify([
    { window: 2, startMs: 0, endMs: 9000, durationMs: 9000 },
    { window: 1, startMs: 0, endMs: 8000, durationMs: 8000 },
]);

const ONE_SECOND_OF_SAMPLES = 16_000;

const makeFakeEngine = (transcribe: jest.Mock): WhisperEngine => {
    const engine = {
        getProfile: () => ({ identity: new AsrEngineIdentity('fake-whisper', '9.9') }),
        initialize: jest.fn().mockResolvedValue(undefined),
        isReady: jest.fn().mockResolvedValue(true),
        dispose: jest.fn().mockResolvedValue(undefined),
        transcribe,
    };

    return engine as unknown as WhisperEngine;
};

function createBenchmark(engine: WhisperEngine): WhisperFreeDecodeBenchmark {
    const logger = { debug: jest.fn(), error: jest.fn(), info: jest.fn(), warn: jest.fn() } as unknown as AppLogger;
    const extractor = {
        readFullPcm: jest.fn().mockResolvedValue(new Float32Array(ONE_SECOND_OF_SAMPLES)),
    } as unknown as AudioSegmentExtractor;
    const factory = { create: jest.fn().mockResolvedValue(engine) };

    return new WhisperFreeDecodeBenchmark(logger, extractor, factory as never);
}

const seedManifest = (): void => {
    const file = new File(`file://${WINDOW_DIRECTORY}windows.json`);
    // same contract as on device: write() does not create parent directories
    file.parentDirectory.create({ intermediates: true, idempotent: true });
    file.write(MANIFEST_JSON);
};

const makeTranscription = (): AsrTranscription =>
    new AsrTranscription(
        [new SpeechSegment(0, 1000, ' bonjour', 0.9)],
        'fr',
        [5, 6],
        new AsrTranscriptionReport(1, 3, 2, 0, false, 0, null, 10, 20, 30),
    );

describe(WhisperFreeDecodeBenchmark, () => {
    beforeEach(() => {
        seedManifest();
        const archive = new File(ARCHIVE_PATH);
        if (archive.exists) {
            archive.delete();
        }
    });

    it('runs the manifest windows in order and exposes the result', async () => {
        const transcribe = jest.fn().mockResolvedValue(makeTranscription());
        const engine = makeFakeEngine(transcribe);
        const benchmark = createBenchmark(engine);

        await benchmark.run(
            '/Documents/turbo_encode_xnnpack_8da8w-v2.pte',
            '/Documents/turbo_state_xnnpack_8da8w-v2.pte',
            WINDOW_DIRECTORY,
        );

        const snapshot = benchmark.snapshot;
        expect(snapshot.error).toBeNull();
        expect(snapshot.status).toBe('done');
        expect(snapshot.result).not.toBeNull();
        expect(snapshot.result?.identityName).toBe('fake-whisper');
        expect(snapshot.result?.language).toBe('fr');
        expect(snapshot.result?.windows.map((window) => window.window)).toEqual([1, 2]);
        expect(snapshot.result?.windows).toHaveLength(2);
        expect(snapshot.result?.nbLoopBreaks).toBe(0);
        expect(engine.initialize).toHaveBeenCalledTimes(1);
        expect(engine.dispose).toHaveBeenCalledTimes(1);
        expect(snapshot.result?.decryptProbe.audioMs).toBe(2000);
        expect(snapshot.result?.decryptProbe.encryptMs).toBeGreaterThanOrEqual(0);
        expect(snapshot.result?.decryptProbe.decryptMs).toBeGreaterThanOrEqual(0);
    });

    it('transcribes each window with the imposed language and the real audio duration', async () => {
        const transcribe = jest.fn().mockImplementation(async () => {
            await new Promise((resolve) => setTimeout(resolve, 5));

            return makeTranscription();
        });
        const benchmark = createBenchmark(makeFakeEngine(transcribe));

        await benchmark.run(
            '/Documents/turbo_encode_xnnpack_8da8w-v2.pte',
            '/Documents/turbo_state_xnnpack_8da8w-v2.pte',
            WINDOW_DIRECTORY,
        );

        expect(transcribe).toHaveBeenCalledTimes(2);
        for (const [audio, options] of transcribe.mock.calls as Array<[Float32Array, AsrTranscriptionOptions]>) {
            expect(audio).toHaveLength(ONE_SECOND_OF_SAMPLES);
            expect(options.language).toBe('fr');
        }
        const result = benchmark.snapshot.result;
        expect(result?.windows[0].audioMs).toBe(1000);
        expect(result?.audioDurationMs).toBe(2000);
        expect(result?.rtf).toBeGreaterThan(0);
        expect(result?.windows[0].rtf).toBeGreaterThan(0);
    });

    it('persists the run archive next to the windows', async () => {
        const transcribe = jest.fn().mockImplementation(async () => {
            await new Promise((resolve) => setTimeout(resolve, 5));

            return makeTranscription();
        });
        const benchmark = createBenchmark(makeFakeEngine(transcribe));

        await benchmark.run(
            '/Documents/turbo_encode_xnnpack_8da8w-v2.pte',
            '/Documents/turbo_state_xnnpack_8da8w-v2.pte',
            WINDOW_DIRECTORY,
        );

        const archive = new File(ARCHIVE_PATH);
        expect(archive.exists).toBe(true);
        const persisted = JSON.parse(await archive.text()) as {
            windows: Array<{ window: number; text: string; tokenIds: number[]; nbGeneratedTokens: number }>;
        };
        expect(persisted.windows[0]).toMatchObject({
            window: 1,
            text: 'bonjour',
            tokenIds: [5, 6],
            nbGeneratedTokens: 2,
        });
    });

    it('disposes the engine even when a window fails', async () => {
        const transcribe = jest.fn().mockRejectedValue(new Error('device exploded'));
        const engine = makeFakeEngine(transcribe);
        const benchmark = createBenchmark(engine);

        await benchmark.run(
            '/Documents/turbo_encode_xnnpack_8da8w-v2.pte',
            '/Documents/turbo_state_xnnpack_8da8w-v2.pte',
            WINDOW_DIRECTORY,
        );

        expect(benchmark.snapshot.error).toContain('device exploded');
        expect(benchmark.snapshot.status).toBe('failed');
        expect(engine.dispose).toHaveBeenCalledTimes(1);
    });
});
