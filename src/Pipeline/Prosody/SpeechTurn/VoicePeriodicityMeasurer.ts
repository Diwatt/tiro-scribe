import { AudioFormat } from '@/Core/AudioFormat';
import { Container } from '@/Core/Container';
import { FftTransformer, Statistics, FrameTaper } from '@/Math';

/**
 * VoicePeriodicityMeasurer - smoothed cepstral peak prominence of one turn (Praat modern
 * defaults, bench-calibrated): the mean parabolic peak prominence in decibels.
 */
export class VoicePeriodicityMeasurer {
    public static readonly PRE_EMPHASIS_HZ = 50;
    public static readonly WINDOW_MS = 50;
    public static readonly HOP_MS = 5;
    public static readonly FFT_SIZE = 1024;
    public static readonly PITCH_FLOOR_HZ = 60;
    public static readonly PITCH_CEILING_HZ = 330;
    public static readonly TREND_FIT_FROM_MS = 1;
    /** Frames computed between two cooperative yields to the event loop. */
    public static readonly FRAMES_BETWEEN_YIELDS = 250;

    private static readonly QUEFRENCY_SMOOTHING_HALF_WIDTH_BINS = 4;
    private static readonly TIME_SMOOTHING_HALF_WIDTH_FRAMES = 2;
    private static readonly TREND_SAMPLE_STEP_BINS = 8;
    private static readonly TREND_SLOPE_LAGS = [8, 16];

    private readonly fft = new FftTransformer(VoicePeriodicityMeasurer.FFT_SIZE);
    private readonly real = new Float64Array(VoicePeriodicityMeasurer.FFT_SIZE);
    private readonly imaginary = new Float64Array(VoicePeriodicityMeasurer.FFT_SIZE);
    private readonly window = FrameTaper.getGaussianTaperOf(
        Math.round(AudioFormat.getNbSamplesOf(VoicePeriodicityMeasurer.WINDOW_MS)),
        4,
    );

    /** Mean cepstral peak prominence in decibels, or null without a voiced frame. */
    public async getVoicePeriodicityDbOf(samples: Float32Array, voicedFrames: readonly boolean[]): Promise<number | null> {
        const frameSamples = this.window.length;
        const hopSamples = Math.round(AudioFormat.getNbSamplesOf(VoicePeriodicityMeasurer.HOP_MS));
        const nbFrames = Math.max(0, Math.floor((samples.length - frameSamples) / hopSamples) + 1);
        if (nbFrames === 0 || !voicedFrames.some((isVoiced) => isVoiced)) {
            return null;
        }
        const prominences: number[] = [];
        const pending: Float64Array[] = [];
        let firstPendingIndex = 0;
        let nextSmoothedIndex = 0;
        for (let frameIndex = 0; frameIndex < nbFrames; frameIndex++) {
            pending.push(this.getFlattenedCepstrumOf(samples, frameIndex * hopSamples, frameSamples));
            while (nextSmoothedIndex + VoicePeriodicityMeasurer.TIME_SMOOTHING_HALF_WIDTH_FRAMES <= frameIndex) {
                prominences.push(this.getProminenceOf(pending, firstPendingIndex, nextSmoothedIndex));
                nextSmoothedIndex += 1;
                while (firstPendingIndex < nextSmoothedIndex - VoicePeriodicityMeasurer.TIME_SMOOTHING_HALF_WIDTH_FRAMES) {
                    pending.shift();
                    firstPendingIndex += 1;
                }
            }
            if (frameIndex % VoicePeriodicityMeasurer.FRAMES_BETWEEN_YIELDS === VoicePeriodicityMeasurer.FRAMES_BETWEEN_YIELDS - 1) {
                await Promise.resolve();
            }
        }
        while (nextSmoothedIndex < nbFrames) {
            prominences.push(this.getProminenceOf(pending, firstPendingIndex, nextSmoothedIndex));
            nextSmoothedIndex += 1;
        }

        return prominences.length > 0 ? Statistics.getAverageOf(prominences) : null;
    }

    /** One frame's power cepstrum in decibels with its trend removed and clipped at zero, back as linear power. */
    private getFlattenedCepstrumOf(samples: Float32Array, offset: number, frameSamples: number): Float64Array {
        const nbBins = VoicePeriodicityMeasurer.FFT_SIZE / 2 + 1;
        const coefficient = Math.exp((-2 * Math.PI * VoicePeriodicityMeasurer.PRE_EMPHASIS_HZ) / AudioFormat.SAMPLE_RATE_HZ);
        this.real.fill(0);
        this.imaginary.fill(0);
        for (let index = 0; index < frameSamples; index++) {
            const previous = offset + index > 0 ? (samples[offset + index - 1] ?? 0) : 0;
            const preEmphasized = (samples[offset + index] ?? 0) - coefficient * previous;
            this.real[index] = preEmphasized * (this.window[index] ?? 0);
        }
        this.fft.transform(this.real, this.imaginary);
        const logPower = new Float64Array(VoicePeriodicityMeasurer.FFT_SIZE);
        for (let bin = 0; bin < nbBins; bin++) {
            logPower[bin] = Math.log(this.getPowerOfBin(bin) + 1e-12);
        }
        for (let bin = 1; bin < nbBins - 1; bin++) {
            logPower[VoicePeriodicityMeasurer.FFT_SIZE - bin] = logPower[bin] ?? 0;
        }
        this.real.set(logPower);
        this.imaginary.fill(0);
        this.fft.inverse(this.real, this.imaginary);
        const decibels = new Float64Array(nbBins);
        for (let bin = 0; bin < nbBins; bin++) {
            const value = this.real[bin] ?? 0;
            decibels[bin] = 10 * Math.log10(value * value + 1e-30);
        }
        const trend = this.getTrendOf(decibels);
        const flattened = new Float64Array(nbBins);
        const quefrencyStepS = 1 / AudioFormat.SAMPLE_RATE_HZ;
        for (let bin = 0; bin < nbBins; bin++) {
            const difference = Math.max(0, (decibels[bin] ?? 0) - (trend.intercept + trend.slope * bin * quefrencyStepS));
            flattened[bin] = 10 ** (difference / 10);
        }

        return flattened;
    }

    private getPowerOfBin(bin: number): number {
        return (this.real[bin] ?? 0) ** 2 + (this.imaginary[bin] ?? 0) ** 2;
    }

    /** Theil-Sen trend of the decibel cepstrum sampled from the fit start, slopes at fixed lags. */
    private getTrendOf(decibels: Float64Array): { slope: number; intercept: number } {
        const quefrencyStepS = 1 / AudioFormat.SAMPLE_RATE_HZ;
        const fitStartBin = Math.ceil((VoicePeriodicityMeasurer.TREND_FIT_FROM_MS / 1000) * AudioFormat.SAMPLE_RATE_HZ);
        const points: { x: number; y: number }[] = [];
        for (let bin = fitStartBin; bin < decibels.length; bin += VoicePeriodicityMeasurer.TREND_SAMPLE_STEP_BINS) {
            points.push({ x: bin * quefrencyStepS, y: decibels[bin] ?? 0 });
        }
        const slopes: number[] = [];
        for (const lag of VoicePeriodicityMeasurer.TREND_SLOPE_LAGS) {
            for (let index = 0; index + lag < points.length; index++) {
                const from = points[index] as { x: number; y: number };
                const to = points[index + lag] as { x: number; y: number };
                if (to.x !== from.x) {
                    slopes.push((to.y - from.y) / (to.x - from.x));
                }
            }
        }
        const slope = Statistics.getMedianOf(slopes);

        return { slope, intercept: Statistics.getMedianOf(points.map((point) => point.y - slope * point.x)) };
    }

    /** Peak prominence in decibels of one smoothed frame: parabolic peak over the trend-free linear cepstrum. */
    private getProminenceOf(pending: readonly Float64Array[], firstPendingIndex: number, frameIndex: number): number {
        const quefrencyStepS = 1 / AudioFormat.SAMPLE_RATE_HZ;
        const binLow = Math.ceil(1 / VoicePeriodicityMeasurer.PITCH_CEILING_HZ / quefrencyStepS);
        const binHigh = Math.floor(1 / VoicePeriodicityMeasurer.PITCH_FLOOR_HZ / quefrencyStepS);
        let bestBin = binLow;
        let bestValue = -Infinity;
        for (let bin = binLow; bin <= binHigh; bin++) {
            const value = this.getSmoothedAt(pending, firstPendingIndex, frameIndex, bin);
            if (value > bestValue) {
                bestValue = value;
                bestBin = bin;
            }
        }
        const peakDb = 10 * Math.log10(Math.max(bestValue, 1e-30));
        if (bestBin <= binLow || bestBin >= binHigh) {
            return peakDb;
        }
        const leftDb = 10 * Math.log10(Math.max(this.getSmoothedAt(pending, firstPendingIndex, frameIndex, bestBin - 1), 1e-30));
        const rightDb = 10 * Math.log10(Math.max(this.getSmoothedAt(pending, firstPendingIndex, frameIndex, bestBin + 1), 1e-30));
        const denominator = leftDb - 2 * peakDb + rightDb;
        const delta = denominator !== 0 ? (0.5 * (leftDb - rightDb)) / denominator : 0;

        return peakDb - 0.25 * (leftDb - rightDb) * delta;
    }

    /** Linear cepstrum of one bin averaged over the time and quefrency smoothing windows around a frame. */
    private getSmoothedAt(
        pending: readonly Float64Array[],
        firstPendingIndex: number,
        frameIndex: number,
        bin: number,
    ): number {
        let sum = 0;
        let nbSummed = 0;
        for (let offset = firstPendingIndex; offset < firstPendingIndex + pending.length; offset++) {
            if (Math.abs(offset - frameIndex) > VoicePeriodicityMeasurer.TIME_SMOOTHING_HALF_WIDTH_FRAMES) {
                continue;
            }
            const frame = pending[offset - firstPendingIndex] as Float64Array;
            for (let delta = -VoicePeriodicityMeasurer.QUEFRENCY_SMOOTHING_HALF_WIDTH_BINS; delta <= VoicePeriodicityMeasurer.QUEFRENCY_SMOOTHING_HALF_WIDTH_BINS; delta++) {
                const smoothedBin = bin + delta;
                if (smoothedBin < 0 || smoothedBin >= frame.length) {
                    continue;
                }
                sum += frame[smoothedBin] ?? 0;
                nbSummed += 1;
            }
        }

        return nbSummed > 0 ? sum / nbSummed : 0;
    }
}

Container.register(VoicePeriodicityMeasurer, () => new VoicePeriodicityMeasurer());
