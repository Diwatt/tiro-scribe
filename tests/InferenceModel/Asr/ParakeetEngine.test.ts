import { AsrException } from '@/Exception';
import { ParakeetAsrModel } from '@/InferenceModel/Asr';
import { ParakeetRunResult } from '@/InferenceModel/Asr/Parakeet/ParakeetRunResult';
import { AsrTranscriptionOptions } from '@/InferenceModel/Asr';
import { ParakeetEngine } from '../../../src/InferenceModel/Asr/Parakeet/ParakeetEngine';

const SAMPLE_RATE_HZ = 16000;

const makeFakeAsr = (metric?: ParakeetRunResult): { run: jest.Mock; initialize: jest.Mock; dispose: jest.Mock; isReady: jest.Mock } => ({
    run: jest.fn(async () => metric ?? new ParakeetRunResult('bonjour', [7, 8], [0, 1], 1, 2, 3, 6, 1, 2, 'fr')),
    initialize: jest.fn(async () => undefined),
    dispose: jest.fn(async () => undefined),
    isReady: jest.fn(async () => true),
});

const makeEngine = (metric?: ParakeetRunResult): { engine: ParakeetEngine; asr: ReturnType<typeof makeFakeAsr> } => {
    const asr = makeFakeAsr(metric);

    return { engine: new ParakeetEngine(asr as unknown as ParakeetAsrModel), asr };
};

const audioOfMs = (durationMs: number): Float32Array => new Float32Array(Math.round((durationMs / 1000) * SAMPLE_RATE_HZ));

describe(ParakeetEngine, () => {
    it('exposes the ParakeetAsrModel statics as profile without loading the model', () => {
        const { engine } = makeEngine();

        const profile = engine.getProfile();

        expect(profile.identity.name).toBe(ParakeetAsrModel.MODEL_NAME);
        expect(profile.identity.version).toBe(ParakeetAsrModel.MODEL_VERSION);
        expect(profile.maxAudioMs).toBe(ParakeetAsrModel.MAX_AUDIO_MS);
        expect(profile.hasTimestamps).toBe(false);
    });

    it('yields one full-input segment with the metric text and the greedy confidence', async () => {
        const { engine } = makeEngine();

        const transcription = await engine.transcribe(audioOfMs(1000), new AsrTranscriptionOptions('fr'));

        expect(transcription.segments).toHaveLength(1);
        expect(transcription.segments[0].startMs).toBe(0);
        expect(transcription.segments[0].endMs).toBe(1000);
        expect(transcription.segments[0].text).toBe('bonjour');
        expect(transcription.segments[0].confidence).toBe(1);
        expect(transcription.languageTag).toBe('fr');
    });

    it('reports the metric token activity as a report', async () => {
        const { engine } = makeEngine();

        const transcription = await engine.transcribe(audioOfMs(1000), new AsrTranscriptionOptions('fr'));

        expect(transcription.report.nbEncodes).toBe(1);
        expect(transcription.report.nbDecodeSteps).toBe(2);
        expect(transcription.report.nbGeneratedTokens).toBe(2);
        expect(transcription.report.isTruncated).toBe(false);
        expect(transcription.report.nbLoopBreaks).toBe(0);
        expect(transcription.report.encodeMs).toBe(3);
        expect(transcription.report.decodeMs).toBe(3);
        expect(transcription.report.wallMs).toBeGreaterThanOrEqual(0);
        expect(transcription.tokenIds).toEqual([7, 8]);
    });

    it('rejects audio past the frozen input length', async () => {
        const { engine } = makeEngine();

        await expect(
            engine.transcribe(audioOfMs(ParakeetAsrModel.MAX_AUDIO_MS + 100), new AsrTranscriptionOptions('fr')),
        ).rejects.toThrow(AsrException);
    });

    it('rejects a language other than the forced prompt language', async () => {
        const { engine } = makeEngine();

        await expect(engine.transcribe(audioOfMs(1000), new AsrTranscriptionOptions('en'))).rejects.toThrow(AsrException);
    });

    it('delegates the lifecycle to the wrapped ParakeetAsrModel', async () => {
        const { engine, asr } = makeEngine();

        await engine.initialize();
        await expect(engine.isReady()).resolves.toBe(true);
        await engine.dispose();

        expect(asr.initialize).toHaveBeenCalledTimes(1);
        expect(asr.isReady).toHaveBeenCalledTimes(1);
        expect(asr.dispose).toHaveBeenCalledTimes(1);
    });
});
