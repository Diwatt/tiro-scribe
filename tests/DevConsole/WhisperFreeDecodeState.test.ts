import { AppLogger } from '@/Core/AppLogger';
import { AsrEngineIdentity, AsrTranscriptionRequest, AsrTranscription, SpeechSegment } from '@/InferenceModel/Asr';
import { AsrTranscriptionReport, TokenGenerationReport } from '@/InferenceModel/Asr';
import { AudioFileDecoder } from '@/DevConsole/Ingest/AudioFileDecoder';
import { WhisperEngine } from '@/InferenceModel/Asr';
import { EncryptionRoundTripTimer } from '@/DevConsole/Benchmark/EncryptionRoundTripTimer';
import { WhisperFreeDecodeState } from '@/DevConsole/State/WhisperFreeDecodeState';
import { PcmSampleConverter } from '@/Math';

jest.mock('@/Core/Container', () => ({
    Container: {
        register: jest.fn(),
        get: jest.fn(() => undefined),
    },
}));

jest.mock('secure-recorder', () => ({
    SecureRecorder: {
        encryptBytes: jest.fn().mockResolvedValue('/cache/encryption_round_trip.dat'),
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
    { segment: 2, startMs: 0, endMs: 9000, durationMs: 9000 },
    { segment: 1, startMs: 0, endMs: 8000, durationMs: 8000 },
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

function createBenchmark(engine: WhisperEngine): WhisperFreeDecodeState {
    const logger = { debug: jest.fn(), error: jest.fn(), info: jest.fn(), warn: jest.fn() } as unknown as AppLogger;
    const decoder = {
        decodeFile: jest.fn().mockResolvedValue(new Float32Array(ONE_SECOND_OF_SAMPLES)),
    } as unknown as AudioFileDecoder;
    const factory = { create: jest.fn().mockResolvedValue(engine) };

    return new WhisperFreeDecodeState(
        logger,
        decoder,
        factory as never,
        new EncryptionRoundTripTimer(new PcmSampleConverter()),
    );
}

const seedManifest = (): void => {
    const file = new File(`file://${WINDOW_DIRECTORY}segments.json`);
    // same contract as on device: write() does not create parent directories
    file.parentDirectory.create({ intermediates: true, idempotent: true });
    file.write(MANIFEST_JSON);
};

const makeTranscription = (): AsrTranscription =>
    new AsrTranscription(
        [new SpeechSegment(0, 1000, ' bonjour', 0.9)],
        'fr',
        [5, 6],
        new AsrTranscriptionReport(1, new TokenGenerationReport(2, 0, 3, false, 0, null), 10, 20, 30),
    );

describe(WhisperFreeDecodeState, () => {
    beforeEach(() => {
        seedManifest();
        const archive = new File(ARCHIVE_PATH);
        if (archive.exists) {
            archive.delete();
        }
    });

    it('runs the manifest segments in order and exposes the result', async () => {
        const transcribe = jest.fn().mockResolvedValue(makeTranscription());
        const engine = makeFakeEngine(transcribe);
        const benchmark = createBenchmark(engine);

        await benchmark.run(
            '/Documents/turbo_encode_xnnpack_8da8w-v2.pte',
            '/Documents/turbo_state_xnnpack_8da8w-v2.pte',
            WINDOW_DIRECTORY,
        );

        const reading = benchmark.state$.get();
        expect(reading.error).toBeNull();
        expect(reading.status).toBe('done');
        expect(reading.result).not.toBeNull();
        expect(reading.result?.engineName).toBe('fake-whisper');
        expect(reading.result?.languageTag).toBe('fr');
        expect(reading.result?.segments.map((segment) => segment.segmentNumber)).toEqual([1, 2]);
        expect(reading.result?.segments).toHaveLength(2);
        expect(reading.result?.nbLoopBreaks).toBe(0);
        expect(engine.initialize).toHaveBeenCalledTimes(1);
        expect(engine.dispose).toHaveBeenCalledTimes(1);
        expect(reading.result?.encryptionRoundTrip.audioDurationMs).toBe(2000);
        expect(reading.result?.encryptionRoundTrip.encryptMs).toBeGreaterThanOrEqual(0);
        expect(reading.result?.encryptionRoundTrip.decryptMs).toBeGreaterThanOrEqual(0);
    });

    it('transcribes each segment with the imposed language and the real audio duration', async () => {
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
        for (const [audio, options] of transcribe.mock.calls as Array<[Float32Array, AsrTranscriptionRequest]>) {
            expect(audio).toHaveLength(ONE_SECOND_OF_SAMPLES);
            expect(options.language).toBe('fr');
        }
        const result = benchmark.state$.get().result;
        expect(result?.segments[0].audioDurationMs).toBe(1000);
        expect(result?.audioDurationMs).toBe(2000);
        expect(result?.realTimeFactor).toBeGreaterThan(0);
        expect(result?.segments[0].realTimeFactor).toBeGreaterThan(0);
    });

    it('writes the run archive next to the segments', async () => {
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
            segments: Array<{ segmentNumber: number; text: string; tokenIds: number[]; nbGeneratedTokens: number }>;
        };
        expect(persisted.segments[0]).toMatchObject({
            segmentNumber: 1,
            text: 'bonjour',
            tokenIds: [5, 6],
            nbGeneratedTokens: 2,
        });
    });

    it('disposes the engine even when a segment fails', async () => {
        const transcribe = jest.fn().mockRejectedValue(new Error('device exploded'));
        const engine = makeFakeEngine(transcribe);
        const benchmark = createBenchmark(engine);

        await benchmark.run(
            '/Documents/turbo_encode_xnnpack_8da8w-v2.pte',
            '/Documents/turbo_state_xnnpack_8da8w-v2.pte',
            WINDOW_DIRECTORY,
        );

        expect(benchmark.state$.get().error).toContain('device exploded');
        expect(benchmark.state$.get().status).toBe('failed');
        expect(engine.dispose).toHaveBeenCalledTimes(1);
    });

    it('reports an empty segment manifest as a failure', async () => {
        const manifest = new File(`file://${WINDOW_DIRECTORY}segments.json`);
        manifest.write('[]');
        const transcribe = jest.fn();
        const benchmark = createBenchmark(makeFakeEngine(transcribe));

        await benchmark.run('/Documents/encoder.pte', '/Documents/state.pte', WINDOW_DIRECTORY);

        expect(benchmark.state$.get().error).toContain('no segment');
        expect(benchmark.state$.get().status).toBe('failed');
        expect(transcribe).not.toHaveBeenCalled();
    });

    it('runs with the default .pte files and segment directory in Documents', async () => {
        const benchmark = createBenchmark(makeFakeEngine(jest.fn()));
        const run = jest.spyOn(benchmark, 'run').mockResolvedValue(undefined);

        await benchmark.runWithDefaultFiles();

        expect(run).toHaveBeenCalledWith(
            expect.stringMatching(/turbo_encode_xnnpack_8da8w-v2\.pte$/),
            expect.stringMatching(/turbo_state_xnnpack_8da8w-v2\.pte$/),
            expect.stringMatching(/podcast_windows_v3$/),
        );
    });

    it('is loading only while a run is in flight', async () => {
        const benchmark = createBenchmark(makeFakeEngine(jest.fn().mockResolvedValue(makeTranscription())));

        expect(benchmark.isLoading()).toBe(false);
        const pending = benchmark.run('/Documents/encoder.pte', '/Documents/state.pte', WINDOW_DIRECTORY);
        expect(benchmark.isLoading()).toBe(true);
        await pending;
        expect(benchmark.isLoading()).toBe(false);
    });
});
