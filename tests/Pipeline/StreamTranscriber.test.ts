/**
 * StreamTranscriber Tests - ZOMBIE Methodology
 *
 * Z - Zero: silent stream produces no speechTurn and never runs the engine
 * O - One: a single closed segment becomes a single speechTurn
 * M - Many: inputs grouped into one engine call, each call one turn
 * B - Boundaries: absolute-clock offsets, samples handed to the engine, input cap
 * I - Interfaces: contract - VAD reset per stream, unattributed speaker label
 * E - Exceptions: model failures propagate out of transcribe
 */

import type { AppLogger } from '@/Core/AppLogger';
import { SpeechTurn } from '@/Entity';
import type { AsrEngine } from '@/InferenceModel/Asr';
import { AsrEngineProfile, AsrEngineIdentity, SpeechSegment, AsrTranscribeReport, AsrTranscribeOptions, AsrTranscription } from '@/InferenceModel/Asr';
import type { Vad } from '@/InferenceModel/Model';
import { PcmSampleConverter } from '@/Math';
import { AudioCutterPolicy } from '../../src/Pipeline/Cut/AudioCutterPolicy';
import { AsrInputSource } from '../../src/Pipeline/AsrInputSource';
import { PipelinePhase } from '../../src/Pipeline/PipelineTimings';
import { SecureRecorder } from 'secure-recorder';
import type { DecryptedChunk, DecryptedStreamReader } from 'secure-recorder';
import type { StreamTranscription } from '../../src/Pipeline/Transcribe/StreamTranscription';
import { StreamTranscriber } from '../../src/Pipeline/Transcribe/StreamTranscriber';

const WINDOW_SAMPLES = 512;
const SAMPLE_RATE_HZ = 16000;
const WINDOW_MS = 32;
const CUTTER_POLICY = AudioCutterPolicy.createForAsr(30000);
const MAX_INPUT_SAMPLES = (CUTTER_POLICY.maxRunMs * SAMPLE_RATE_HZ) / 1000;
const SILENCE_AMPLITUDE = 0;
const SPEECH_AMPLITUDE = 1000;
const SILENT_PROBABILITY = 0.1;
const VOICED_PROBABILITY = 0.9;
const TRANSCRIPT_ONE = 'Bonjour, ceci est un test.';
const TRANSCRIPT_TWO = 'Deuxieme segment.';
const LANGUAGE = 'fr';
const FAKE_IDENTITY = new AsrEngineIdentity('fake-asr', '9.9');

type WindowSpec = { amplitude: number; probability: number };

class FakeEngine implements AsrEngine {
    public transcribe: jest.Mock;

    public constructor(private readonly inputTexts: readonly string[]) {
        this.transcribe = jest.fn((audio: Float32Array): Promise<AsrTranscription> => {
            const durationMs = Math.round((audio.length / SAMPLE_RATE_HZ) * 1000);
            const text = this.inputTexts[Math.min(this.transcribe.mock.calls.length, this.inputTexts.length) - 1] ?? '';

            return Promise.resolve(
                new AsrTranscription(
                    [new SpeechSegment(0, durationMs, text, 1)],
                    'fr',
                    [5, 6],
                    new AsrTranscribeReport(1, 1, 1, 0, false, 0, null, 1, 2, 3),
                ),
            );
        });
    }

    public getProfile(): AsrEngineProfile {
        return new AsrEngineProfile(FAKE_IDENTITY, CUTTER_POLICY.maxRunMs, false);
    }

    public async initialize(): Promise<void> {}

    public async isReady(): Promise<boolean> {
        return true;
    }

    public async dispose(): Promise<void> {}
}

class FakeReader {
    public constructor(private readonly chunks: Uint8Array[]) {}

    public async *[Symbol.asyncIterator](): AsyncGenerator<DecryptedChunk> {
        let data = this.chunks.shift();
        while (data !== undefined) {
            yield { data, isLast: this.chunks.length === 0 };

            data = this.chunks.shift();
        }
    }

    public async close(): Promise<void> {}
}

const makeFakeReader = (chunks: Uint8Array[]): DecryptedStreamReader => new FakeReader(chunks) as unknown as DecryptedStreamReader;

const windowBytes = (amplitude: number): Uint8Array => {
    const samples = new Int16Array(WINDOW_SAMPLES);
    samples.fill(amplitude);

    return new Uint8Array(samples.buffer);
};

const makeChunks = (specs: WindowSpec[], windowsPerChunk: number[]): Uint8Array[] => {
    const chunks: Uint8Array[] = [];
    let offset = 0;

    for (const nbWindows of windowsPerChunk) {
        const part = specs.slice(offset, offset + nbWindows);
        const nbSamples = part.length * WINDOW_SAMPLES;
        const samples = new Int16Array(nbSamples);

        part.forEach((spec, windowIndex) => {
            samples.fill(spec.amplitude, windowIndex * WINDOW_SAMPLES, (windowIndex + 1) * WINDOW_SAMPLES);
        });

        chunks.push(new Uint8Array(samples.buffer));
        offset += nbWindows;
    }

    return chunks;
};

const makeFakeVad = (specs: WindowSpec[]): { getConfig: () => { windowSamples: number; sampleRateHz: number }; reset: jest.Mock; run: jest.Mock } => {
    const script = specs.map((spec) => spec.probability);
    return {
        getConfig: () => ({ windowSamples: WINDOW_SAMPLES, sampleRateHz: SAMPLE_RATE_HZ }),
        reset: jest.fn(),
        run: jest.fn(async () => script.length > 0 ? script.shift() : 0.1),
    };
};

const silentSpecs = (nbWindows: number): WindowSpec[] =>
    Array.from({ length: nbWindows }, () => ({ amplitude: SILENCE_AMPLITUDE, probability: SILENT_PROBABILITY }));

const voicedSpecs = (nbWindows: number): WindowSpec[] =>
    Array.from({ length: nbWindows }, () => ({ amplitude: SPEECH_AMPLITUDE, probability: VOICED_PROBABILITY }));

async function transcribeSpecs(
    specs: WindowSpec[],
    windowsPerChunk: number[],
    inputTexts: string[],
    tailSamples?: number,
): Promise<{
    transcriber: StreamTranscriber;
    transcription: StreamTranscription;
    vad: ReturnType<typeof makeFakeVad>;
    engine: FakeEngine;
}> {
    const vad = makeFakeVad(specs);
    const engine = new FakeEngine(inputTexts);
    const chunks = makeChunks(specs, windowsPerChunk);

    if (tailSamples !== undefined) {
        const tailSamplesArray = new Int16Array(tailSamples);
        tailSamplesArray.fill(SILENCE_AMPLITUDE);
        chunks.push(new Uint8Array(tailSamplesArray.buffer));
    }

    jest.spyOn(SecureRecorder, 'openDecryptedStream').mockResolvedValue(makeFakeReader(chunks));
    const transcriber = makeTranscriber(vad, engine);

    const transcription = await transcriber.transcribe('/fixtures/session.dat', LANGUAGE);

    return { transcriber, transcription, vad, engine };
}

const makeTranscriber = (
    vad: ReturnType<typeof makeFakeVad>,
    engine: FakeEngine,
    logger: AppLogger = { debug: jest.fn(), error: jest.fn() } as unknown as AppLogger,
): StreamTranscriber =>
    new StreamTranscriber(
        new AsrInputSource(vad as unknown as Vad, new PcmSampleConverter(), CUTTER_POLICY),
        engine,
        logger,
    );

describe('StreamTranscriber - ZOMBIE Tests', () => {
    describe('Z - Zero Tests', () => {
        it('should return no speechTurn on a fully silent stream and never run the engine', async () => {
            const specs = silentSpecs(100);

            const { transcription, engine } = await transcribeSpecs(specs, [100], []);

            expect(transcription.speechTurns).toEqual([]);
            expect(engine.transcribe).not.toHaveBeenCalled();
        });
    });

    describe('O - One Tests', () => {
        it('should transcribe one closed segment with absolute-clock boundaries', async () => {
            const specs = [
                ...silentSpecs(60),
                ...voicedSpecs(100),
                ...silentSpecs(3),
            ];

            const { transcription, engine } = await transcribeSpecs(specs, [80, 83], [TRANSCRIPT_ONE]);

            expect(transcription.speechTurns.length).toBe(1);
            expect(transcription.speechTurns[0].startTime).toBe(54 * WINDOW_MS);
            expect(transcription.speechTurns[0].endTime).toBe(163 * WINDOW_MS);
            expect(transcription.speechTurns[0].text).toBe(TRANSCRIPT_ONE);
            expect(transcription.speechTurns[0].speakerLabel).toBe(SpeechTurn.UNATTRIBUTED_SPEAKER_LABEL);
            expect(transcription.speechTurns[0].speakerConfidence).toBeNull();
            expect(transcription.speechTurns[0].confidence).toBe(1);
            expect(engine.transcribe).toHaveBeenCalledTimes(1);
            const transcribedSamples = engine.transcribe.mock.calls[0][0] as Float32Array;
            expect(transcribedSamples.length).toBe(109 * WINDOW_SAMPLES);
        });

        it('should return cumulative pipeline timings', async () => {
            const specs = [
                ...silentSpecs(60),
                ...voicedSpecs(100),
                ...silentSpecs(3),
            ];

            const { transcription } = await transcribeSpecs(specs, [163], [TRANSCRIPT_ONE]);

            expect(transcription.timings.getMs(PipelinePhase.Decrypt)).toBeGreaterThanOrEqual(0);
            expect(transcription.timings.getMs(PipelinePhase.Convert)).toBeGreaterThanOrEqual(0);
            expect(transcription.timings.getMs(PipelinePhase.Vad)).toBeGreaterThanOrEqual(0);
            expect(transcription.timings.getMs(PipelinePhase.Cut)).toBeGreaterThanOrEqual(0);
            expect(transcription.timings.getMs(PipelinePhase.Asr)).toBeGreaterThanOrEqual(0);
            expect(transcription.timings.getTotalMs()).toBeGreaterThanOrEqual(transcription.timings.getMs(PipelinePhase.Asr));
            expect(transcription.asrModelName).toBe(FAKE_IDENTITY.name);
            expect(transcription.asrModelVersion).toBe(FAKE_IDENTITY.version);
        });

        it('should produce the trailing open segment at end of stream', async () => {
            const specs = [
                ...silentSpecs(60),
                ...voicedSpecs(100),
            ];

            const { transcription } = await transcribeSpecs(specs, [160], [TRANSCRIPT_ONE]);

            expect(transcription.speechTurns.length).toBe(1);
            expect(transcription.speechTurns[0].startTime).toBe(54 * WINDOW_MS);
            expect(transcription.speechTurns[0].endTime).toBe(160 * WINDOW_MS);
        });
    });

    describe('M - Many Tests', () => {
        it('should produce one engine call and one speechTurn per continuous input at a long silence', async () => {
            const specs = [
                ...silentSpecs(60),
                ...voicedSpecs(150),
                ...silentSpecs(22),
                ...voicedSpecs(150),
                ...silentSpecs(3),
            ];

            const { transcription, engine } = await transcribeSpecs(specs, [130, 130, 125], [TRANSCRIPT_ONE, TRANSCRIPT_TWO]);
            const speechTurns = transcription.speechTurns;

            expect(engine.transcribe).toHaveBeenCalledTimes(2);
            expect(engine.transcribe.mock.calls[0][0] as Float32Array).toHaveLength(162 * WINDOW_SAMPLES);
            expect(engine.transcribe.mock.calls[1][0] as Float32Array).toHaveLength(159 * WINDOW_SAMPLES);
            expect(speechTurns.length).toBe(2);
            expect(speechTurns[0].startTime).toBe(54 * WINDOW_MS);
            expect(speechTurns[0].endTime).toBe(216 * WINDOW_MS);
            expect(speechTurns[0].text).toBe(TRANSCRIPT_ONE);
            expect(speechTurns[1].startTime).toBe(226 * WINDOW_MS);
            expect(speechTurns[1].endTime).toBe(385 * WINDOW_MS);
            expect(speechTurns[1].text).toBe(TRANSCRIPT_TWO);
            expect(speechTurns[0].speakerLabel).toBe(SpeechTurn.UNATTRIBUTED_SPEAKER_LABEL);
            expect(speechTurns[1].speakerLabel).toBe(SpeechTurn.UNATTRIBUTED_SPEAKER_LABEL);
            expect(speechTurns[0].id).not.toBe(speechTurns[1].id);
        });

        it('should produce one speechTurn for a whole continuous window that absorbed a short silence', async () => {
            const specs = [
                ...silentSpecs(60),
                ...voicedSpecs(100),
                ...silentSpecs(3),
                ...silentSpecs(20),
                ...voicedSpecs(80),
                ...silentSpecs(3),
            ];

            const { transcription, engine } = await transcribeSpecs(specs, [286], [TRANSCRIPT_ONE]);

            expect(engine.transcribe).toHaveBeenCalledTimes(1);
            expect(engine.transcribe.mock.calls[0][0] as Float32Array).toHaveLength(212 * WINDOW_SAMPLES);
            expect(transcription.speechTurns.length).toBe(1);
            expect(transcription.speechTurns[0].startTime).toBe(54 * WINDOW_MS);
            expect(transcription.speechTurns[0].endTime).toBe(266 * WINDOW_MS);
        });

        it('should drop the leftover samples that never filled a whole window', async () => {
            const specs = [
                ...silentSpecs(60),
                ...voicedSpecs(100),
                ...silentSpecs(3),
            ];

            const { transcription, vad } = await transcribeSpecs(specs, [120, 43], [TRANSCRIPT_ONE], 100);

            expect(transcription.speechTurns.length).toBe(1);
            expect(vad.run).toHaveBeenCalledTimes(163);
        });
    });

    describe('B - Boundary Tests', () => {
        it('should produce one engine call per full input on continuous voice past the input cap', async () => {
            const specs = [
                ...silentSpecs(60),
                ...voicedSpecs(940),
            ];

            const { transcription, engine } = await transcribeSpecs(specs, [500, 500], [TRANSCRIPT_ONE, TRANSCRIPT_TWO]);
            const speechTurns = transcription.speechTurns;

            expect(engine.transcribe).toHaveBeenCalledTimes(2);
            const firstRunInputSamples = engine.transcribe.mock.calls[0][0] as Float32Array;
            expect(firstRunInputSamples.length).toBeLessThanOrEqual(MAX_INPUT_SAMPLES);
            expect(speechTurns.length).toBe(2);
            expect(speechTurns[0].startTime).toBe(54 * WINDOW_MS);
            expect(speechTurns[0].endTime).toBe(835 * WINDOW_MS);
            expect(speechTurns[0].endTime - speechTurns[0].startTime).toBe(781 * WINDOW_MS);
            expect(speechTurns[0].text).toBe(TRANSCRIPT_ONE);
            expect(speechTurns[1].startTime).toBe(835 * WINDOW_MS);
            expect(speechTurns[1].text).toBe(TRANSCRIPT_TWO);
        });

        it('should reset the VAD state at the start of every stream', async () => {
            const specs = [
                ...silentSpecs(60),
                ...voicedSpecs(100),
                ...silentSpecs(3),
            ];
            const vad = makeFakeVad(specs);
            const engine = new FakeEngine([TRANSCRIPT_ONE]);
            jest.spyOn(SecureRecorder, 'openDecryptedStream').mockResolvedValue(makeFakeReader(makeChunks(specs, [163])));
            const transcriber = makeTranscriber(vad, engine);

            await transcriber.transcribe('/fixtures/first.dat', LANGUAGE);
            await transcriber.transcribe('/fixtures/second.dat', LANGUAGE);

            expect(vad.reset).toHaveBeenCalledTimes(2);
        });
    });

    describe('E - Exception Tests', () => {
        it('should let VAD failures propagate out of transcribe', async () => {
            const vad = makeFakeVad([]);
            vad.run.mockRejectedValueOnce(new Error('VAD bundle failure'));
            const engine = new FakeEngine([TRANSCRIPT_ONE]);
            jest.spyOn(SecureRecorder, 'openDecryptedStream').mockResolvedValue(
                makeFakeReader(makeChunks([{ amplitude: SILENCE_AMPLITUDE, probability: SILENT_PROBABILITY }], [1])),
            );
            const transcriber = makeTranscriber(vad, engine);

            await expect(transcriber.transcribe('/fixtures/broken.dat', LANGUAGE)).rejects.toThrow('VAD bundle failure');
        });

        it('should impose the session language on the engine', async () => {
            const specs = [
                ...silentSpecs(60),
                ...voicedSpecs(100),
                ...silentSpecs(3),
            ];

            const { engine } = await transcribeSpecs(specs, [163], [TRANSCRIPT_ONE]);

            const options = engine.transcribe.mock.calls[0][1] as AsrTranscribeOptions;
            expect(options.language).toBe(LANGUAGE);
        });
    });
});
