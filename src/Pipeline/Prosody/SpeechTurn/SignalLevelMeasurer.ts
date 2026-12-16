import { Container } from '@/Core/Container';
import type { AudioFrameGrid } from '../Value/AudioFrameGrid';

/**
 * SignalLevelMeasurer - RMS level of raw PCM frames over a frame grid, in
 * dBFS (decibels relative to full scale): 0 is the ceiling, speech sits below
 * it and digital silence reads at the floor, never -Infinity.
 */
export class SignalLevelMeasurer {
    /** The floor of a silent frame: -120 dBFS, the level of digital silence. */
    public static readonly SILENCE_FLOOR_DBFS = -120;

    public getLevelsDbfs(samples: Float32Array, grid: AudioFrameGrid): number[] {
        const levelsDbfs: number[] = [];
        for (let index = 0; index < grid.getFrameCountIn(samples.length); index++) {
            levelsDbfs.push(this.getFrameLevelDbfs(samples, grid.getFrameStartSampleOf(index), grid.windowSamples));
        }

        return levelsDbfs;
    }

    private getFrameLevelDbfs(samples: Float32Array, offset: number, frameSamples: number): number {
        if (frameSamples <= 0) {
            return SignalLevelMeasurer.SILENCE_FLOOR_DBFS;
        }
        let sumOfSquares = 0;
        for (let index = offset; index < offset + frameSamples; index++) {
            const sample = samples[index] as number;
            sumOfSquares += sample * sample;
        }
        const rms = Math.sqrt(sumOfSquares / frameSamples);
        if (rms <= 0) {
            return SignalLevelMeasurer.SILENCE_FLOOR_DBFS;
        }

        return Math.max(SignalLevelMeasurer.SILENCE_FLOOR_DBFS, 20 * Math.log10(rms));
    }
}

Container.register(SignalLevelMeasurer, () => new SignalLevelMeasurer());
