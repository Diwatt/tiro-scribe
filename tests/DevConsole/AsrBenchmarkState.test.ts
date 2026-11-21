jest.mock('@/Core/Container', () => ({
    Container: {
        register: jest.fn(),
        get: jest.fn(() => undefined),
    },
}));

jest.mock('react-native-executorch', () => ({
    download: jest.fn(),
    models: { speechToText: { WHISPER: { SMALL: { DEFAULT: 'whisper-small' } } } },
    createWhisperSpeechToText: jest.fn(),
}));

import type { AppLogger } from '@/Core/AppLogger';
import type { Transcriber } from '@/DevConsole/Benchmark/Transcriber';
import type { TranscriberFactory } from '@/DevConsole/Benchmark/TranscriberFactory';
import { BenchmarkException } from '@/DevConsole/Exception/BenchmarkException';
import type { AudioFileDecoder } from '@/DevConsole/Ingest/AudioFileDecoder';
import { AsrBenchmarkState } from '@/DevConsole/State/AsrBenchmarkState';

const WAV_PATH = '/Documents/gloria_rogers_01.wav';

function createFakeDecoder(nbSamples: number): AudioFileDecoder {
    return {
        decodeFile: jest.fn().mockResolvedValue(new Float32Array(nbSamples).fill(0.25)),
    } as unknown as AudioFileDecoder;
}

function createFakeTranscriber(transcript: string): Transcriber {
    return {
        transcribe: jest.fn().mockResolvedValue(transcript),
        dispose: jest.fn().mockResolvedValue(undefined),
    };
}

function createBenchmark(decoder: AudioFileDecoder, transcriber: Transcriber): AsrBenchmarkState {
    const logger = { debug: jest.fn(), error: jest.fn(), info: jest.fn(), warn: jest.fn() } as unknown as AppLogger;
    const factory: TranscriberFactory = { create: jest.fn().mockResolvedValue(transcriber) };

    return new AsrBenchmarkState(logger, decoder, factory);
}

describe('AsrBenchmarkState', () => {
    it('starts with an empty snapshot and is not loading', () => {
        const benchmark = createBenchmark(createFakeDecoder(16000), createFakeTranscriber('hello'));

        expect(benchmark.isLoading()).toBe(false);
        expect(benchmark.state$.get().result).toBeNull();
        expect(benchmark.state$.get().error).toBeNull();
    });

    it('decodes the wav and transcribes it', async () => {
        const decoder = createFakeDecoder(16000);
        const transcriber = createFakeTranscriber('hello world');
        const benchmark = createBenchmark(decoder, transcriber);

        await benchmark.run(WAV_PATH, 'en');

        expect(decoder.decodeFile).toHaveBeenCalledWith(WAV_PATH);
        expect(transcriber.transcribe).toHaveBeenCalledWith(expect.any(Float32Array), 'en');
        expect(benchmark.state$.get().result?.transcript).toBe('hello world');
    });

    it('computes the audio duration and real-time factor from the sample count at 16 kHz', async () => {
        const benchmark = createBenchmark(createFakeDecoder(32000), createFakeTranscriber('hello'));

        await benchmark.run(WAV_PATH, 'en');

        expect(benchmark.state$.get().result?.audioDurationMs).toBe(2000);
        expect(benchmark.state$.get().result?.realTimeFactor).toBeGreaterThanOrEqual(0);
    });

    it('disposes the transcriber after transcription', async () => {
        const transcriber = createFakeTranscriber('hello');
        const benchmark = createBenchmark(createFakeDecoder(16000), transcriber);

        await benchmark.run(WAV_PATH, 'en');

        expect(transcriber.dispose).toHaveBeenCalled();
        expect(benchmark.isLoading()).toBe(false);
    });

    it('runs with the form values set through the setters', async () => {
        const decoder = createFakeDecoder(16000);
        const transcriber = createFakeTranscriber('bonjour');
        const benchmark = createBenchmark(decoder, transcriber);

        benchmark.setWavPath(WAV_PATH);
        benchmark.setLanguageTag('fr');
        await benchmark.runWithFormValues();

        expect(benchmark.wavPath$.get()).toBe(WAV_PATH);
        expect(benchmark.languageTag$.get()).toBe('fr');
        expect(decoder.decodeFile).toHaveBeenCalledWith(WAV_PATH);
        expect(transcriber.transcribe).toHaveBeenCalledWith(expect.any(Float32Array), 'fr');
        expect(benchmark.state$.get().result?.transcript).toBe('bonjour');
    });

    it('rejects an empty language tag', async () => {
        const benchmark = createBenchmark(createFakeDecoder(16000), createFakeTranscriber('hello'));

        await expect(benchmark.run(WAV_PATH, '')).rejects.toThrow(BenchmarkException);
    });

    it('rejects empty audio without calling the transcriber', async () => {
        const transcriber = createFakeTranscriber('hello');
        const benchmark = createBenchmark(createFakeDecoder(0), transcriber);

        await expect(benchmark.run(WAV_PATH, 'en')).rejects.toThrow('Audio is empty');
        expect(transcriber.transcribe).not.toHaveBeenCalled();
    });

    it('reports the error and stops loading when transcription fails', async () => {
        const failingTranscriber: Transcriber = {
            transcribe: jest.fn().mockRejectedValue(new Error('decode failed')),
            dispose: jest.fn().mockResolvedValue(undefined),
        };
        const benchmark = createBenchmark(createFakeDecoder(16000), failingTranscriber);

        await expect(benchmark.run(WAV_PATH, 'en')).rejects.toThrow('decode failed');

        expect(benchmark.state$.get().error).toContain('decode failed');
        expect(benchmark.state$.get().result).toBeNull();
        expect(benchmark.isLoading()).toBe(false);
    });

    it('reports a non-Error failure as its string form', async () => {
        const failingTranscriber: Transcriber = {
            transcribe: jest.fn().mockRejectedValue('native crash'),
            dispose: jest.fn().mockResolvedValue(undefined),
        };
        const benchmark = createBenchmark(createFakeDecoder(16000), failingTranscriber);

        await expect(benchmark.run(WAV_PATH, 'en')).rejects.toBe('native crash');

        expect(benchmark.state$.get().error).toBe('native crash');
    });
});
