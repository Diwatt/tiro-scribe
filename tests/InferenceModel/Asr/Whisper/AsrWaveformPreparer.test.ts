import { TiroDsp, TiroDspUnavailableException } from 'tiro-dsp';
import type { AppLogger } from '@/Core/AppLogger';
import { AsrException } from '@/Exception';
import { AsrInputNormalizer, AsrWaveformPreparer, WhisperEncoder } from '@/InferenceModel/Asr';

const makeLogger = (): AppLogger =>
    ({ debug: jest.fn(), error: jest.fn(), info: jest.fn(), warn: jest.fn() }) as unknown as AppLogger;

const makeNativeDsp = (prepareAsrInput: jest.Mock): TiroDsp => ({ prepareAsrInput }) as unknown as TiroDsp;

const makeUnavailableDsp = (): TiroDsp =>
    makeNativeDsp(
        jest.fn((): Float32Array => {
            throw new TiroDspUnavailableException('TiroDsp native module is unavailable');
        }),
    );

const makePreparer = (dsp: TiroDsp, logger: AppLogger = makeLogger()): AsrWaveformPreparer =>
    new AsrWaveformPreparer(new AsrInputNormalizer(), dsp, logger);

const quietTake = (nbSamples = 16_000): Float32Array => {
    const samples = new Float32Array(nbSamples);
    for (let index = 0; index < nbSamples; index++) {
        samples[index] = 0.05 * Math.sin((2 * Math.PI * 220 * index) / 16_000);
    }

    return samples;
};

describe(AsrWaveformPreparer, () => {
    it('delegates the conditioning to the native TiroDsp module', () => {
        const prepared = new Float32Array(WhisperEncoder.WAVEFORM_SAMPLES);
        const prepareAsrInput = jest.fn((): Float32Array => prepared);
        const preparer = makePreparer(makeNativeDsp(prepareAsrInput));

        const result = preparer.prepare(quietTake());

        expect(result).toBe(prepared);
        expect(prepareAsrInput).toHaveBeenCalledWith(expect.any(Float32Array), WhisperEncoder.WAVEFORM_SAMPLES);
    });

    it('falls back to the TypeScript conditioner once when TiroDsp is unavailable', () => {
        const logger = makeLogger();
        const prepareAsrInput = jest.fn((): Float32Array => {
            throw new TiroDspUnavailableException('TiroDsp native module is unavailable');
        });
        const preparer = makePreparer(makeNativeDsp(prepareAsrInput), logger);

        const first = preparer.prepare(quietTake());
        const second = preparer.prepare(quietTake());

        expect(first).toHaveLength(WhisperEncoder.WAVEFORM_SAMPLES);
        expect(second).toHaveLength(WhisperEncoder.WAVEFORM_SAMPLES);
        expect(prepareAsrInput).toHaveBeenCalledTimes(1);
        expect(logger.warn).toHaveBeenCalledTimes(1);
        expect(logger.warn).toHaveBeenCalledWith(
            '[AsrWaveformPreparer] TiroDsp unavailable, falling back to the TypeScript conditioner',
        );
    });

    it('lifts a quiet take and pads it with zeros up to the frozen segment', () => {
        const preparer = makePreparer(makeUnavailableDsp());

        const prepared = preparer.prepare(quietTake());

        expect(prepared).toHaveLength(WhisperEncoder.WAVEFORM_SAMPLES);
        const rms = Math.sqrt(prepared.reduce((total, sample) => total + sample * sample, 0) / 16_000);
        expect(20 * Math.log10(rms)).toBeCloseTo(AsrInputNormalizer.TARGET_RMS_DBFS, 0);
        expect(prepared.slice(16_000).every((sample) => sample === 0)).toBe(true);
    });

    it('leaves a loud take untouched and only pads it', () => {
        const loud = new Float32Array(16_000).fill(0.25);
        const preparer = makePreparer(makeUnavailableDsp());

        const prepared = preparer.prepare(loud);

        expect(Array.from(prepared.slice(0, 16_000))).toEqual(Array.from(loud));
    });

    it('rejects samples outside [-1, 1] before lifting them', () => {
        const samples = quietTake(1_024);
        samples[0] = 1.5;
        const preparer = makePreparer(makeUnavailableDsp());

        expect(() => preparer.prepare(samples)).toThrow(AsrException);
    });

    it('surfaces a native conditioning failure as an AsrException', () => {
        const prepareAsrInput = jest.fn((): Float32Array => {
            throw new Error('Whisper expects float samples within [-1, 1]');
        });
        const preparer = makePreparer(makeNativeDsp(prepareAsrInput));

        expect(() => preparer.prepare(quietTake())).toThrow(AsrException);
    });
});
