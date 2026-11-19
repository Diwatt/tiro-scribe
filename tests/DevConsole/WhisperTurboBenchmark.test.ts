import { AudioSegmentExtractor } from '@/DevConsole/Ingest/AudioSegmentExtractor';
import { AppLogger } from '@/Core/AppLogger';
import { WhisperTurboBenchmark } from '@/DevConsole/State/WhisperTurboBenchmark';
import { WhisperTurboBenchmarkSnapshot } from '@/DevConsole/Data/WhisperTurboBenchmarkSnapshot';
import { WhisperTurboModeResult } from '@/DevConsole/Data/WhisperTurboModeResult';
import { WhisperTurboWindowResult } from '@/DevConsole/Data/WhisperTurboWindowResult';
import { TimingStats } from '@/DevConsole/Data/TimingStats';
import type { WhisperTurboRunner } from '@/DevConsole/Benchmark/WhisperTurboRunner';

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

const makeModeResult = (mode: string): WhisperTurboModeResult => {
    const window = WhisperTurboWindowResult.create('window_01', 1, 1, 1, 3, 3, 3, TimingStats.create([1]));

    return WhisperTurboModeResult.create(
        mode,
        60_000,
        30_000,
        TimingStats.create([1]),
        TimingStats.create([2]),
        TimingStats.create([3]),
        3,
        3,
        [window],
    );
};

function createFakeRunner(): WhisperTurboRunner {
    const window = WhisperTurboWindowResult.create('window_01', 1, 1, 1, 3, 3, 3, TimingStats.create([1]));
    const runner = {
        load: jest.fn().mockResolvedValue(1234),
        getEncoderBackends: jest.fn().mockReturnValue('forward: xnnpack'),
        getStateBackends: jest.fn().mockReturnValue('forward: xnnpack'),
        beginMode: jest.fn(),
        runWindow: jest.fn().mockReturnValue(window),
        endMode: jest.fn().mockImplementation((mode: string) => makeModeResult(mode)),
        dispose: jest.fn(),
    };

    return runner as unknown as WhisperTurboRunner;
}

function createBenchmark(runner: WhisperTurboRunner, cooldownMs: number = WHISPER_TEST_COOLDOWN_MS): WhisperTurboBenchmark {
    const logger = { debug: jest.fn(), error: jest.fn(), info: jest.fn(), warn: jest.fn() } as unknown as AppLogger;
    const extractor = {
        readFullPcm: jest.fn().mockImplementation(async (path: string) => {
            if (path.includes('window_02')) {
                return new Float32Array(WAVEFORM_SAMPLES);
            }

            return new Float32Array(WAVEFORM_SAMPLES).fill(0.5);
        }),
    } as unknown as AudioSegmentExtractor;
    const factory = { create: jest.fn().mockResolvedValue(runner) };

    return new WhisperTurboBenchmark(logger, extractor, factory as never, cooldownMs);
}

const WAVEFORM_SAMPLES = 480_000;
const WHISPER_TEST_COOLDOWN_MS = 1;

const seedFixture = (content: string): void => {
    const file = new File(FIXTURE_PATH);
    // same contract as on device: write() does not create parent directories
    file.parentDirectory.create({ intermediates: true, idempotent: true });
    file.write(content);
};

async function waitForStatus(benchmark: WhisperTurboBenchmark, prefix: string): Promise<void> {
    for (let attempt = 0; attempt < 200; attempt++) {
        const status = benchmark.snapshot.status ?? '';
        if (status.startsWith(prefix)) {
            return;
        }
        await new Promise((resolve) => setTimeout(resolve, 10));
    }

    throw new Error(`status never reached '${prefix}' (last: '${benchmark.snapshot.status}')`);
}

describe(WhisperTurboBenchmark, () => {
    beforeEach(() => {
        seedFixture(FIXTURE_JSON);
        const archive = new File(ARCHIVE_PATH);
        if (archive.exists) {
            archive.delete();
        }
    });

    it('runs both modes on the pushed fixture and exposes the result', async () => {
        const runner = createFakeRunner();
        const benchmark = createBenchmark(runner);

        await benchmark.run(
            '/Documents/turbo_encode_xnnpack_8da8w-v2.pte',
            '/Documents/turbo_state_xnnpack_8da8w-v2.pte',
            '/Documents/device_teacher_forcing.json',
            '/Documents/',
        );

        const snapshot = benchmark.snapshot;
        expect(snapshot.error).toBeNull();
        expect(snapshot.status).toBe('done');
        expect(snapshot.result).not.toBeNull();
        expect(snapshot.result?.loadLatencyMs).toBe(1234);
        expect(snapshot.result?.modes).toHaveLength(2);
        expect(snapshot.result?.modes[0].mode).toBe('notimestamps');
        expect(snapshot.result?.modes[1].mode).toBe('timestamps');
    });

    it('runs only the mode the fixture declares without a thermal break', async () => {
        seedFixture(NTS_ONLY_FIXTURE_JSON);
        const runner = createFakeRunner();
        const benchmark = createBenchmark(runner);

        await benchmark.run(
            '/Documents/turbo_encode_xnnpack_8da8w-v2.pte',
            '/Documents/turbo_state_xnnpack_8da8w-v2.pte',
            '/Documents/device_teacher_forcing.json',
            '/Documents/',
        );

        const snapshot = benchmark.snapshot;
        expect(snapshot.error).toBeNull();
        expect(snapshot.status).toBe('done');
        expect(snapshot.result?.modes).toHaveLength(1);
        expect(snapshot.result?.modes[0].mode).toBe('notimestamps');
    });

    it('pauses between the two modes with a cooling-down status', async () => {
        const runner = createFakeRunner();
        const benchmark = createBenchmark(runner, 100);
        const runPromise = benchmark.run(
            '/Documents/turbo_encode_xnnpack_8da8w-v2.pte',
            '/Documents/turbo_state_xnnpack_8da8w-v2.pte',
            '/Documents/device_teacher_forcing.json',
            '/Documents/',
        );

        await waitForStatus(benchmark, 'cooling down');
        expect(benchmark.snapshot.status).toContain('cooling down');
        await runPromise;
        expect(benchmark.snapshot.status).toBe('done');
    });

    it('loads each waveform once per window', async () => {
        const runner = createFakeRunner();
        const benchmark = createBenchmark(runner);

        await benchmark.run(
            '/Documents/turbo_encode_xnnpack_8da8w-v2.pte',
            '/Documents/turbo_state_xnnpack_8da8w-v2.pte',
            '/Documents/device_teacher_forcing.json',
            '/Documents/',
        );

        const extractor = (benchmark as unknown as { segmentExtractor: AudioSegmentExtractor }).segmentExtractor;
        expect(extractor.readFullPcm).toHaveBeenCalledTimes(2);
    });

    it('disposes the runner even when a mode throws', async () => {
        const runner = createFakeRunner();
        (runner.runWindow as jest.Mock).mockImplementation(() => {
            throw new Error('device exploded');
        });
        const benchmark = createBenchmark(runner);

        await benchmark.run(
            '/Documents/turbo_encode_xnnpack_8da8w-v2.pte',
            '/Documents/turbo_state_xnnpack_8da8w-v2.pte',
            '/Documents/device_teacher_forcing.json',
            '/Documents/',
        );

        expect(runner.dispose).toHaveBeenCalled();
        expect(benchmark.snapshot.error).toContain('device exploded');
        expect(benchmark.snapshot.status).toBe('failed');
    });

    it('rejects a variant mismatch between the fixture and the loaded programs', async () => {
        const runner = createFakeRunner();
        const benchmark = createBenchmark(runner);

        await benchmark.run('/Documents/other_encode.pte', '/Documents/turbo_state_xnnpack_8da8w-v2.pte', '/Documents/device_teacher_forcing.json', '/Documents/');

        expect(runner.load).not.toHaveBeenCalled();
        expect(runner.dispose).not.toHaveBeenCalled();
        expect(benchmark.snapshot.error).toContain('regenerate the fixture for this variant');
        expect(benchmark.snapshot.status).toBe('failed');
    });

    it('persists the run archive with per-window stats before reporting done', async () => {
        const runner = createFakeRunner();
        const benchmark = createBenchmark(runner);

        await benchmark.run(
            '/Documents/turbo_encode_xnnpack_8da8w-v2.pte',
            '/Documents/turbo_state_xnnpack_8da8w-v2.pte',
            '/Documents/device_teacher_forcing.json',
            '/Documents/',
        );

        expect(benchmark.snapshot.status).toBe('done');
        const archiveFile = new File(ARCHIVE_PATH);
        expect(archiveFile.exists).toBe(true);
        const archive = JSON.parse(await archiveFile.text());
        expect(archive.modes).toHaveLength(2);
        expect(archive.modes[0].mode).toBe('notimestamps');
        expect(archive.modes[0].windows[0].windowName).toBe('window_01');
        expect(archive.modes[0].windows[0].encodeStats.nbSamples).toBe(1);
    });

    it('reports a fixture error and never loads the programs', async () => {
        seedFixture('not json');
        const runner = createFakeRunner();
        const benchmark = createBenchmark(runner);

        await benchmark.run(
            '/Documents/turbo_encode_xnnpack_8da8w-v2.pte',
            '/Documents/turbo_state_xnnpack_8da8w-v2.pte',
            '/Documents/device_teacher_forcing.json',
            '/Documents/',
        );

        expect(runner.load).not.toHaveBeenCalled();
        expect(runner.dispose).not.toHaveBeenCalled();
        expect(benchmark.snapshot.error).toContain('not valid JSON');
        expect(benchmark.snapshot.isLoading).toBe(false);
    });

    it('rejects windows that do not match the 30 s contract', async () => {
        const runner = createFakeRunner();
        const logger = { debug: jest.fn(), error: jest.fn(), info: jest.fn(), warn: jest.fn() } as unknown as AppLogger;
        const extractor = {
            readFullPcm: jest.fn().mockResolvedValue(new Float32Array(1600)),
        } as unknown as AudioSegmentExtractor;
        const benchmark = new WhisperTurboBenchmark(logger, extractor, { create: jest.fn().mockResolvedValue(runner) } as never, WHISPER_TEST_COOLDOWN_MS);

        await benchmark.run(
            '/Documents/turbo_encode_xnnpack_8da8w-v2.pte',
            '/Documents/turbo_state_xnnpack_8da8w-v2.pte',
            '/Documents/device_teacher_forcing.json',
            '/Documents/',
        );

        expect(runner.load).not.toHaveBeenCalled();
        expect(benchmark.snapshot.error).toContain('window_01.wav has 1600 samples');
    });

    it('builds a fresh snapshot from the observables', () => {
        const benchmark = new WhisperTurboBenchmark(
            { debug: jest.fn(), error: jest.fn(), info: jest.fn(), warn: jest.fn() } as unknown as AppLogger,
            {} as AudioSegmentExtractor,
            { create: jest.fn() } as never,
            WHISPER_TEST_COOLDOWN_MS,
        );

        expect(benchmark.snapshot).toEqual(WhisperTurboBenchmarkSnapshot.create());
    });
});
