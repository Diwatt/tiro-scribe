import { TiroDsp } from 'tiro-dsp';
import { AudioFormat } from '@/Core/AudioFormat';
import { Container } from '@/Core/Container';

/**
 * HighFrequencyEnergyMeasurer - eGeMAPS alpha ratio of one turn: band energies summed
 * over every voiced frame (LTAS), read as 10*log10(high/low) decibels.
 */
export class HighFrequencyEnergyMeasurer {
    public constructor(private readonly dsp: TiroDsp) {}

    /** LTAS alpha ratio in decibels, or null when no voiced frame measures. */
    public getHighFrequencyEnergyRatioDbOf(samples: Float32Array, voicedFrames: readonly boolean[]): number | null {
        return this.dsp.measureHighFrequencyEnergyRatioDb(samples, AudioFormat.SAMPLE_RATE_HZ, voicedFrames);
    }
}

Container.register(HighFrequencyEnergyMeasurer, () => new HighFrequencyEnergyMeasurer(new TiroDsp()));
