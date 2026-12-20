import { TiroDsp } from 'tiro-dsp';
import { AudioFormat } from '@/Core/AudioFormat';
import { Container } from '@/Core/Container';

/**
 * VoicePeriodicityMeasurer - smoothed cepstral peak prominence of one turn (Praat modern
 * defaults, bench-calibrated): the mean parabolic peak prominence in decibels.
 */
export class VoicePeriodicityMeasurer {
    public constructor(private readonly dsp: TiroDsp) {}

    /** Mean cepstral peak prominence in decibels, or null without a voiced frame. */
    public async getVoicePeriodicityDbOf(
        samples: Float32Array,
        voicedFrames: readonly boolean[],
    ): Promise<number | null> {
        return this.dsp.measureVoicePeriodicityDb(
            samples,
            AudioFormat.SAMPLE_RATE_HZ,
            voicedFrames.some((isVoiced) => isVoiced),
        );
    }
}

Container.register(VoicePeriodicityMeasurer, () => new VoicePeriodicityMeasurer(new TiroDsp()));
