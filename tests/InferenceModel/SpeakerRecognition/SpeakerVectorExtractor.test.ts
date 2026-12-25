/**
 * SpeakerVectorExtractor Tests - ZOMBIE Methodology
 *
 * Z - Zero: runtime/model failures are wrapped in SpeakerVectorExtractionException
 * O - One: features under one window produce a single CAM++ call
 * M - Many: features over several windows are embedded per window and averaged
 * B - Boundaries: the last partial window is zero-padded to the frozen input
 * I - Interfaces: spoken phrase policy - unit-length embeddings, unit-length mean
 * E - Exceptions: empty features and model failures propagate wrapped
 */

import { SpeakerVectorExtractionException } from '@/Exception';
import { SpeakerVector } from '@/InferenceModel/SpeakerRecognition/SpeakerVector';
import { SpeakerVectorExtractor } from '@/InferenceModel/SpeakerRecognition/SpeakerVectorExtractor';

jest.mock('@/Core/Container', () => ({
    Container: { register: jest.fn(), get: jest.fn(() => undefined) },
}));

const NUM_MEL_BINS = 80;
const WINDOW_ELEMENTS = 250 * NUM_MEL_BINS;
const TEN_SECONDS_FRAMES = 1000;

const makeModel = () => ({
    getConfig: jest.fn(() => ({ numMelBins: NUM_MEL_BINS, embeddingDim: 3 })),
    run: jest.fn(async (_features: Float32Array) => [0.1, 0.2, 0.3]),
});

const makeRuntime = (model: ReturnType<typeof makeModel>) => ({
    load: jest.fn().mockResolvedValue(undefined),
    getModel: jest.fn().mockResolvedValue(model),
    dispose: jest.fn().mockResolvedValue(undefined),
});

const makeSpectrogramExtractor = (features: Float32Array) => ({
    extract: jest.fn().mockResolvedValue(features),
});

describe('SpeakerVectorExtractor', () => {
    it('embeds a phrase shorter than 2.5 s as one zero-padded 250-frame window', async () => {
        const model = makeModel();
        const features = new Float32Array(WINDOW_ELEMENTS - 1);
        const extractor = new SpeakerVectorExtractor(makeSpectrogramExtractor(features) as never, makeRuntime(model) as never);

        const result = await extractor.extract(new Float32Array([0.1]));

        expect(model.run).toHaveBeenCalledTimes(1);
        const window = jest.mocked(model.run).mock.calls[0][0];
        expect(window).toBeInstanceOf(Float32Array);
        expect(window).toHaveLength(WINDOW_ELEMENTS);
        expect(window[WINDOW_ELEMENTS - 1]).toBe(0);
        expect(result).toBeInstanceOf(SpeakerVector);
        expect(result.vector).toHaveLength(3);
    });

    it('embeds a 10 s enrollment clip as four 250-frame windows and averages them', async () => {
        const model = makeModel();
        const features = new Float32Array(TEN_SECONDS_FRAMES * NUM_MEL_BINS);
        const extractor = new SpeakerVectorExtractor(makeSpectrogramExtractor(features) as never, makeRuntime(model) as never);

        await extractor.extract(new Float32Array([0.1]));

        expect(model.run).toHaveBeenCalledTimes(4);
        for (const [window] of jest.mocked(model.run).mock.calls) {
            expect(window).toHaveLength(WINDOW_ELEMENTS);
        }
    });

    it('pads the last of four windows when the clip overshoots 10 s by one frame', async () => {
        const model = makeModel();
        const features = new Float32Array((TEN_SECONDS_FRAMES + 1) * NUM_MEL_BINS);
        const extractor = new SpeakerVectorExtractor(makeSpectrogramExtractor(features) as never, makeRuntime(model) as never);

        await extractor.extract(new Float32Array([0.1]));

        expect(model.run).toHaveBeenCalledTimes(5);
        const lastWindow = jest.mocked(model.run).mock.calls[4][0];
        expect(lastWindow).toHaveLength(WINDOW_ELEMENTS);
        expect(lastWindow[lastWindow.length - 1]).toBe(0);
    });

    it('embeds every window and averages the unit-length embeddings', async () => {
        const model = makeModel();
        model.run
            .mockResolvedValueOnce([1, 0, 0])
            .mockResolvedValueOnce([0, 1, 0]);
        const features = new Float32Array(WINDOW_ELEMENTS + 1);
        const extractor = new SpeakerVectorExtractor(makeSpectrogramExtractor(features) as never, makeRuntime(model) as never);

        const result = await extractor.extract(new Float32Array([0.1]));

        expect(model.run).toHaveBeenCalledTimes(2);
        expect(result.vector[0]).toBeCloseTo(Math.SQRT1_2, 10);
        expect(result.vector[1]).toBeCloseTo(Math.SQRT1_2, 10);
        expect(result.vector[2]).toBeCloseTo(0, 10);
        expect(result.confidence).toBeCloseTo(Math.SQRT1_2, 10);
    });

    it('keeps a unit-length vector and full confidence for a single coherent window', async () => {
        const model = makeModel();
        model.run.mockResolvedValue([3, 4]);
        const extractor = new SpeakerVectorExtractor(
            makeSpectrogramExtractor(new Float32Array(WINDOW_ELEMENTS)) as never,
            makeRuntime(model) as never,
        );

        const result = await extractor.extract(new Float32Array([0.1]));

        expect(result.vector[0]).toBeCloseTo(0.6, 10);
        expect(result.vector[1]).toBeCloseTo(0.8, 10);
        expect(result.confidence).toBeCloseTo(1, 10);
    });

    it('rejects PCM that yields no feature window with the extraction error, unwrapped', async () => {
        const extractor = new SpeakerVectorExtractor(
            makeSpectrogramExtractor(new Float32Array(0)) as never,
            makeRuntime(makeModel()) as never,
        );

        await expect(extractor.extract(new Float32Array([1]))).rejects.toThrow('PCM too short for speaker embedding');
    });

    it('wraps model load failures in SpeakerVectorExtractionException', async () => {
        const runtime = makeRuntime(makeModel());
        runtime.getModel.mockRejectedValueOnce(new Error('no session'));
        const extractor = new SpeakerVectorExtractor(
            makeSpectrogramExtractor(new Float32Array(WINDOW_ELEMENTS)) as never,
            runtime as never,
        );

        await expect(extractor.extract(new Float32Array([1]))).rejects.toThrow(SpeakerVectorExtractionException);
    });

    it('wraps feature extraction failures in SpeakerVectorExtractionException', async () => {
        const spectrogramExtractor = makeSpectrogramExtractor(new Float32Array(WINDOW_ELEMENTS));
        spectrogramExtractor.extract.mockRejectedValueOnce(new Error('native failure'));
        const extractor = new SpeakerVectorExtractor(spectrogramExtractor as never, makeRuntime(makeModel()) as never);

        await expect(extractor.extract(new Float32Array([1]))).rejects.toThrow(SpeakerVectorExtractionException);
    });

    it('wraps model inference failures in SpeakerVectorExtractionException', async () => {
        const model = makeModel();
        model.run.mockRejectedValueOnce(new Error('inference failure'));
        const extractor = new SpeakerVectorExtractor(
            makeSpectrogramExtractor(new Float32Array(WINDOW_ELEMENTS)) as never,
            makeRuntime(model) as never,
        );

        await expect(extractor.extract(new Float32Array([1]))).rejects.toThrow(SpeakerVectorExtractionException);
    });

    it('releases the runtime resources on dispose after initialisation', async () => {
        const runtime = makeRuntime(makeModel());
        const extractor = new SpeakerVectorExtractor(
            makeSpectrogramExtractor(new Float32Array(WINDOW_ELEMENTS)) as never,
            runtime as never,
        );

        await extractor.extract(new Float32Array([1]));
        await extractor.dispose();

        expect(runtime.dispose).toHaveBeenCalledTimes(1);
    });
});
