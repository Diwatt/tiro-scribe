import { AudioFileDecoder } from '@/DevConsole/Ingest/AudioFileDecoder';
import { AppLogger } from '@/Core/AppLogger';
import { WhisperTeacherForcingState } from '@/DevConsole/State/WhisperTeacherForcingState';
import { WhisperTeacherForcingSnapshot } from '@/DevConsole/Value/WhisperTeacherForcingSnapshot';
import { WhisperTeacherForcingModeResult } from '@/DevConsole/Value/WhisperTeacherForcingModeResult';
import { WhisperTeacherForcingSegmentResult } from '@/DevConsole/Value/WhisperTeacherForcingSegmentResult';
import { TimingStats } from '@/DevConsole/Value/TimingStats';
import type { WhisperTeacherForcedDecoder } from '@/DevConsole/Benchmark/WhisperTeacherForcedDecoder';
import type { TimestampsMode } from '@/InferenceModel/Asr';

jest.mock('@/Core/Container', () => ({
    Container: {
        register: jest.fn(),
        get: jest.fn(() => undefined),
    },
}));

// The gate's global mock replaces the whole module: restore the real one so the
// class-based API runs against jest-expo's in-memory filesystem.
jest.mock('expo-file-system', () => jest.requireActual('expo-file-system'));

import { File } from 'expo-file-system';

const FIXTURE_JSON = JSON.stringify({
    suppress_tokens: [1],
    encoders: {
        encoder: 'fixtures-local/turbo_encode_xnnpack_8da8w-v2.pte',
        state: 'fixtures-local/turbo_state_xnnpack_8da8w-v2.pte',
    },
    modes: {
        notimestamps: {
            window_01: [{ seek: 0, tokens: [50258, 50265, 50360, 50364, 5, 6] }],
            window_02: [{ seek: 0, tokens: [50258, 50265, 50360, 50364, 9] }],
        },
        timestamps: {
            window_01: [{ seek: 0, tokens: [50258, 50265, 50360, 5, 6, 50257] }],
            window_02: [{ seek: 0, tokens: [50258, 50265, 50360, 9, 10] }],
        },
    },
});

const NTS_ONLY_FIXTURE_JSON = JSON.stringify({
    suppress_tokens: [1],
    encoders: {
        encoder: 'fixtures-local/turbo_encode_xnnpack_8da8w-v2.pte',
        state: 'fixtures-local/turbo_state_xnnpack_8da8w-v2.pte',
    },
    modes: {
        notimestamps: {
            window_01: [{ seek: 0, tokens: [50258, 50265, 50360, 50364, 5, 6] }],
            window_02: [{ seek: 0, tokens: [50258, 50265, 50360, 50364, 9] }],
        },
    },
});

const FIXTURE_PATH = 'file:///Documents/device_teacher_forcing.json';
const ARCHIVE_PATH = 'file:///Documents/whisper_bench_results.json';

const makeSegmentResult = (): WhisperTeacherForcingSegmentResult =>
    new WhisperTeacherForcingSegmentResult('window_01', 1, 1, 1, 3, 3, 3, TimingStats.fromDurations([1]));

const makeModeResult = (mode: TimestampsMode): WhisperTeacherForcingModeResult =>
    WhisperTeacherForcingModeResult.create(
        mode,
        60_000,
        30_000,
        TimingStats.fromDurations([1]),
        TimingStats.fromDurations([2]),
        TimingStats.fromDurations([3]),
        [makeSegmentResult()],
    );

function createFakeDecoder(): WhisperTeacherForcedDecoder {
    const decoder = {
        load: jest.fn().mockResolvedValue(1234),
        getEncoderBackends: jest.fn().mockReturnValue('forward: xnnpack'),
        getStateBackends: jest.fn().mockReturnValue('forward: xnnpack'),
        startMode: jest.fn(),
        decodeSegment: jest.fn().mockReturnValue(makeSegmentResult()),
        finishMode: jest.fn().mockImplementation((mode: TimestampsMode) => makeModeResult(mode)),
        dispose: jest.fn(),
    };

    return decoder as unknown as WhisperTeacherForcedDecoder;
}

function createBenchmark(
    decoder: WhisperTeacherForcedDecoder,
    coolDownMs: number = TEST_COOL_DOWN_MS,
): WhisperTeacherForcingState {
    const logger = { debug: jest.fn(), error: jest.fn(), info: jest.fn(), warn: jest.fn() } as unknown as AppLogger;
    const audioFileDecoder = {
        decodeFile: jest.fn().mockImplementation(async (path: string) => {
            if (path.includes('window_02')) {
                return new Float32Array(NB_WAVEFORM_SAMPLES);
            }

            return new Float32Array(NB_WAVEFORM_SAMPLES).fill(0.5);
        }),
    } as unknown as AudioFileDecoder;
    const factory = { create: jest.fn().mockResolvedValue(decoder) };

    return new WhisperTeacherForcingState(logger, audioFileDecoder, factory as never, coolDownMs);
}

const NB_WAVEFORM_SAMPLES = 480_000;
const TEST_COOL_DOWN_MS = 1;

const seedFixture = (content: string): void => {
    const file = new File(FIXTURE_PATH);
    // same contract as on device: write() does not create parent directories
    file.parentDirectory.create({ intermediates: true, idempotent: true });
    file.write(content);
};

async function waitForStatus(benchmark: WhisperTeacherForcingState, prefix: string): Promise<void> {
    for (let attempt = 0; attempt < 200; attempt++) {
        const status = benchmark.state$.get().status ?? '';
        if (status.startsWith(prefix)) {
            return;
        }
        await new Promise((resolve) => setTimeout(resolve, 10));
    }

    throw new Error(`status never reached '${prefix}' (last: '${benchmark.state$.get().status}')`);
}

describe(WhisperTeacherForcingState, () => {
    beforeEach(() => {
        seedFixture(FIXTURE_JSON);
        const archive = new File(ARCHIVE_PATH);
        if (archive.exists) {
            archive.delete();
        }
    });

    it('runs both modes on the pushed fixture and exposes the result', async () => {
        const decoder = createFakeDecoder();
        const benchmark = createBenchmark(decoder);

        await benchmark.run(
            '/Documents/turbo_encode_xnnpack_8da8w-v2.pte',
            '/Documents/turbo_state_xnnpack_8da8w-v2.pte',
            '/Documents/device_teacher_forcing.json',
            '/Documents/',
        );

        const snapshot = benchmark.state$.get();
        expect(snapshot.error).toBeNull();
        expect(snapshot.status).toBe('done');
        expect(snapshot.result).not.toBeNull();
        expect(snapshot.result?.loadMs).toBe(1234);
        expect(snapshot.result?.modes).toHaveLength(2);
        expect(snapshot.result?.modes[0].timestampsMode).toBe('notimestamps');
        expect(snapshot.result?.modes[1].timestampsMode).toBe('timestamps');
    });

    it('runs only the mode the fixture declares without a thermal break', async () => {
        seedFixture(NTS_ONLY_FIXTURE_JSON);
        const decoder = createFakeDecoder();
        const benchmark = createBenchmark(decoder);

        await benchmark.run(
            '/Documents/turbo_encode_xnnpack_8da8w-v2.pte',
            '/Documents/turbo_state_xnnpack_8da8w-v2.pte',
            '/Documents/device_teacher_forcing.json',
            '/Documents/',
        );

        const snapshot = benchmark.state$.get();
        expect(snapshot.error).toBeNull();
        expect(snapshot.status).toBe('done');
        expect(snapshot.result?.modes).toHaveLength(1);
        expect(snapshot.result?.modes[0].timestampsMode).toBe('notimestamps');
    });

    it('pauses between the two modes with a cooling-down status', async () => {
        const decoder = createFakeDecoder();
        const benchmark = createBenchmark(decoder, 100);
        const runPromise = benchmark.run(
            '/Documents/turbo_encode_xnnpack_8da8w-v2.pte',
            '/Documents/turbo_state_xnnpack_8da8w-v2.pte',
            '/Documents/device_teacher_forcing.json',
            '/Documents/',
        );

        await waitForStatus(benchmark, 'cooling down');
        expect(benchmark.state$.get().status).toContain('cooling down');
        await runPromise;
        expect(benchmark.state$.get().status).toBe('done');
    });

    it('loads each waveform once per segment', async () => {
        const decoder = createFakeDecoder();
        const benchmark = createBenchmark(decoder);

        await benchmark.run(
            '/Documents/turbo_encode_xnnpack_8da8w-v2.pte',
            '/Documents/turbo_state_xnnpack_8da8w-v2.pte',
            '/Documents/device_teacher_forcing.json',
            '/Documents/',
        );

        const audioFileDecoder = (benchmark as unknown as { audioFileDecoder: AudioFileDecoder }).audioFileDecoder;
        expect(audioFileDecoder.decodeFile).toHaveBeenCalledTimes(2);
    });

    it('disposes the decoder even when a mode throws', async () => {
        const decoder = createFakeDecoder();
        (decoder.decodeSegment as jest.Mock).mockImplementation(() => {
            throw new Error('device exploded');
        });
        const benchmark = createBenchmark(decoder);

        await benchmark.run(
            '/Documents/turbo_encode_xnnpack_8da8w-v2.pte',
            '/Documents/turbo_state_xnnpack_8da8w-v2.pte',
            '/Documents/device_teacher_forcing.json',
            '/Documents/',
        );

        expect(decoder.dispose).toHaveBeenCalled();
        expect(benchmark.state$.get().error).toContain('device exploded');
        expect(benchmark.state$.get().status).toBe('failed');
    });

    it('rejects a variant mismatch between the fixture and the loaded programs', async () => {
        const decoder = createFakeDecoder();
        const benchmark = createBenchmark(decoder);

        await benchmark.run('/Documents/other_encode.pte', '/Documents/turbo_state_xnnpack_8da8w-v2.pte', '/Documents/device_teacher_forcing.json', '/Documents/');

        expect(decoder.load).not.toHaveBeenCalled();
        expect(decoder.dispose).not.toHaveBeenCalled();
        expect(benchmark.state$.get().error).toContain('regenerate the fixture for this variant');
        expect(benchmark.state$.get().status).toBe('failed');
    });

    it('writes the run archive with per-segment stats before reporting done', async () => {
        const decoder = createFakeDecoder();
        const benchmark = createBenchmark(decoder);

        await benchmark.run(
            '/Documents/turbo_encode_xnnpack_8da8w-v2.pte',
            '/Documents/turbo_state_xnnpack_8da8w-v2.pte',
            '/Documents/device_teacher_forcing.json',
            '/Documents/',
        );

        expect(benchmark.state$.get().status).toBe('done');
        const archiveFile = new File(ARCHIVE_PATH);
        expect(archiveFile.exists).toBe(true);
        const archive = JSON.parse(await archiveFile.text());
        expect(archive.modes).toHaveLength(2);
        expect(archive.modes[0].timestampsMode).toBe('notimestamps');
        expect(archive.modes[0].segments[0].segmentName).toBe('window_01');
        expect(archive.modes[0].segments[0].encodeStats.nbSamples).toBe(1);
    });

    it('reports a fixture error and never loads the programs', async () => {
        seedFixture('not json');
        const decoder = createFakeDecoder();
        const benchmark = createBenchmark(decoder);

        await benchmark.run(
            '/Documents/turbo_encode_xnnpack_8da8w-v2.pte',
            '/Documents/turbo_state_xnnpack_8da8w-v2.pte',
            '/Documents/device_teacher_forcing.json',
            '/Documents/',
        );

        expect(decoder.load).not.toHaveBeenCalled();
        expect(decoder.dispose).not.toHaveBeenCalled();
        expect(benchmark.state$.get().error).toContain('not valid JSON');
        expect(benchmark.state$.get().isLoading).toBe(false);
    });

    it('rejects segments that do not match the 30 s contract', async () => {
        const decoder = createFakeDecoder();
        const logger = { debug: jest.fn(), error: jest.fn(), info: jest.fn(), warn: jest.fn() } as unknown as AppLogger;
        const audioFileDecoder = {
            decodeFile: jest.fn().mockResolvedValue(new Float32Array(1600)),
        } as unknown as AudioFileDecoder;
        const benchmark = new WhisperTeacherForcingState(
            logger,
            audioFileDecoder,
            { create: jest.fn().mockResolvedValue(decoder) } as never,
            TEST_COOL_DOWN_MS,
        );

        await benchmark.run(
            '/Documents/turbo_encode_xnnpack_8da8w-v2.pte',
            '/Documents/turbo_state_xnnpack_8da8w-v2.pte',
            '/Documents/device_teacher_forcing.json',
            '/Documents/',
        );

        expect(decoder.load).not.toHaveBeenCalled();
        expect(benchmark.state$.get().error).toContain('window_01.wav has 1600 samples');
    });

    it('starts idle with an empty snapshot', () => {
        const benchmark = new WhisperTeacherForcingState(
            { debug: jest.fn(), error: jest.fn(), info: jest.fn(), warn: jest.fn() } as unknown as AppLogger,
            {} as AudioFileDecoder,
            { create: jest.fn() } as never,
            TEST_COOL_DOWN_MS,
        );

        expect(benchmark.isLoading()).toBe(false);
        expect(benchmark.state$.get()).toEqual(new WhisperTeacherForcingSnapshot());
    });

    it('runs with the default .pte files and fixture in Documents', async () => {
        const benchmark = createBenchmark(createFakeDecoder());
        const run = jest.spyOn(benchmark, 'run').mockResolvedValue(undefined);

        await benchmark.runWithDefaultFiles();

        expect(run).toHaveBeenCalledWith(
            expect.stringMatching(/turbo_encode_xnnpack_8da8w-v2\.pte$/),
            expect.stringMatching(/turbo_state_xnnpack_8da8w-v2\.pte$/),
            expect.stringMatching(/device_teacher_forcing\.json$/),
            expect.any(String),
        );
    });
});
