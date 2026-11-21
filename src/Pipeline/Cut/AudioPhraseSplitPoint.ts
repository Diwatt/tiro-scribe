import type { AudioCutterPolicy } from './AudioCutterPolicy';
import type { AudioPhraseWindow } from './AudioPhraseWindow';

/**
 * AudioPhraseSplitPoint - where to split a spoken phrase that outgrew the frozen
 * ASR input: the quietest frame of the policy energy search tail, preferring
 * non-voiced frames (short internal pauses), never past the policy max phrase
 * and never inside the policy minimum cut tail. getNbWindowsBeforeCut returns
 * how many windows to commit before the cut.
 */
export class AudioPhraseSplitPoint {
    private readonly minTailWindows: number;
    private readonly nbMaxWindows: number;
    private readonly searchWindows: number;

    public constructor(
        private readonly policy: AudioCutterPolicy,
        private readonly sampleRateHz: number,
        private readonly windowSamples: number,
    ) {
        this.searchWindows = Math.ceil(policy.energySearchMs / this.getWindowMs());
        this.minTailWindows = Math.floor(policy.minCutTailMs / this.getWindowMs());
        this.nbMaxWindows = Math.floor(this.toSamples(policy.maxRunMs) / windowSamples);
    }

    public getNbWindowsBeforeCut(storedWindows: readonly AudioPhraseWindow[]): number {
        const nbWindows = Math.min(storedWindows.length, this.nbMaxWindows);
        const searchStart = Math.max(this.minTailWindows, nbWindows - this.searchWindows);

        let bestFrame = nbWindows - 1;
        let bestScore = Number.POSITIVE_INFINITY;
        for (let frame = searchStart; frame < nbWindows; frame += 1) {
            const score = this.policy.getFrameScore(
                AudioPhraseSplitPoint.getRootMeanSquare(storedWindows[frame].samples),
                storedWindows[frame].isVoiced,
            );
            if (score < bestScore) {
                bestScore = score;
                bestFrame = frame;
            }
        }

        return bestFrame + 1;
    }

    private getWindowMs(): number {
        return (this.windowSamples / this.sampleRateHz) * 1000;
    }

    private toSamples(ms: number): number {
        return Math.floor((ms / 1000) * this.sampleRateHz);
    }

    private static getRootMeanSquare(samples: Float32Array): number {
        if (samples.length === 0) {
            return 0;
        }

        let squaredSum = 0;
        for (const sample of samples) {
            squaredSum += sample * sample;
        }

        return Math.sqrt(squaredSum / samples.length);
    }
}
