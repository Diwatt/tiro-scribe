import { AudioFormat } from '@/Core/AudioFormat';
import { Container } from '@/Core/Container';
import { FftTransformer, FrameTaper } from '@/Math';

/**
 * HighFrequencyEnergyMeasurer - eGeMAPS alpha ratio of one turn: band energies summed
 * over every voiced frame (LTAS), read as 10*log10(high/low) decibels.
 */
export class HighFrequencyEnergyMeasurer {
    public static readonly WINDOW_MS = 20;
    public static readonly HOP_MS = 10;
    public static readonly FFT_SIZE = 512;
    public static readonly LOW_BAND_MAX_HZ = 1_000;
    public static readonly HIGH_BAND_MAX_HZ = 5_000;
    /** Power floor of an empty band: -120 dB, the digital-silence level. */
    public static readonly SILENCE_FLOOR_POWER = 1e-12;

    private readonly fft = new FftTransformer(HighFrequencyEnergyMeasurer.FFT_SIZE);
    private readonly real = new Float64Array(HighFrequencyEnergyMeasurer.FFT_SIZE);
    private readonly imaginary = new Float64Array(HighFrequencyEnergyMeasurer.FFT_SIZE);
    private readonly window = FrameTaper.getHammingTaperOf(
        Math.round(AudioFormat.getNbSamplesOf(HighFrequencyEnergyMeasurer.WINDOW_MS)),
    );

    /** LTAS alpha ratio in decibels, or null when no voiced frame measures. */
    public getHighFrequencyEnergyRatioDbOf(samples: Float32Array, voicedFrames: readonly boolean[]): number | null {
        const windowSamples = this.window.length;
        const hopSamples = Math.round(AudioFormat.getNbSamplesOf(HighFrequencyEnergyMeasurer.HOP_MS));
        const nbFrames = Math.max(0, Math.floor((samples.length - windowSamples) / hopSamples) + 1);
        let lowEnergy = 0;
        let highEnergy = 0;
        let nbVoicedFrames = 0;
        for (let frameIndex = 0; frameIndex < nbFrames; frameIndex++) {
            if (!this.isVoicedFrameAt(frameIndex, hopSamples, windowSamples, voicedFrames)) {
                continue;
            }
            this.fillSpectrum(samples, frameIndex * hopSamples, windowSamples);
            const binHz = AudioFormat.SAMPLE_RATE_HZ / HighFrequencyEnergyMeasurer.FFT_SIZE;
            for (let bin = 0; bin <= HighFrequencyEnergyMeasurer.FFT_SIZE / 2; bin++) {
                const frequencyHz = bin * binHz;
                if (frequencyHz > HighFrequencyEnergyMeasurer.HIGH_BAND_MAX_HZ) {
                    break;
                }
                const power = (this.real[bin] ?? 0) ** 2 + (this.imaginary[bin] ?? 0) ** 2;
                if (frequencyHz < HighFrequencyEnergyMeasurer.LOW_BAND_MAX_HZ) {
                    lowEnergy += power;
                } else {
                    highEnergy += power;
                }
            }
            nbVoicedFrames += 1;
        }
        if (nbVoicedFrames === 0) {
            return null;
        }

        return 10 * Math.log10(highEnergy / Math.max(lowEnergy, HighFrequencyEnergyMeasurer.SILENCE_FLOOR_POWER));
    }

    private fillSpectrum(samples: Float32Array, offset: number, windowSamples: number): void {
        this.real.fill(0);
        this.imaginary.fill(0);
        for (let index = 0; index < windowSamples; index++) {
            this.real[index] = (samples[offset + index] ?? 0) * (this.window[index] ?? 0);
        }
        this.fft.transform(this.real, this.imaginary);
    }

    private isVoicedFrameAt(
        frameIndex: number,
        hopSamples: number,
        windowSamples: number,
        voicedFrames: readonly boolean[],
    ): boolean {
        const centreSample = frameIndex * hopSamples + windowSamples / 2;
        const voicedIndex = Math.floor(centreSample / hopSamples);

        return voicedFrames[voicedIndex] === true;
    }
}

Container.register(HighFrequencyEnergyMeasurer, () => new HighFrequencyEnergyMeasurer());
