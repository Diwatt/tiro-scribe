import type { AudioCutterPolicy } from './Value/AudioCutterPolicy';
import type { AudioPhraseFrame } from './Value/AudioPhraseFrame';

/**
 * AudioPhraseSplitPointFinder - where to split a spoken phrase that outgrew the frozen
 * ASR input: the quietest frame of the policy energy search tail, preferring
 * non-voiced frames (short internal pauses), never past the policy max phrase
 * and never inside the policy minimum cut tail. getNbFramesBeforeCut returns
 * how many segments to commit before the cut.
 */
export class AudioPhraseSplitPointFinder {
    private readonly minTailFrames: number;
    private readonly nbMaxFrames: number;
    private readonly searchFrames: number;

    public constructor(
        private readonly policy: AudioCutterPolicy,
        private readonly sampleRateHz: number,
        private readonly windowSamples: number,
    ) {
        this.searchFrames = Math.ceil(policy.energySearchMs / this.getFrameMs());
        this.minTailFrames = Math.floor(policy.minCutTailMs / this.getFrameMs());
        this.nbMaxFrames = Math.floor(this.toSamples(policy.maxRunMs) / windowSamples);
    }

    public getNbFramesBeforeCut(storedFrames: readonly AudioPhraseFrame[]): number {
        const nbFrames = Math.min(storedFrames.length, this.nbMaxFrames);
        const searchStart = Math.max(this.minTailFrames, nbFrames - this.searchFrames);

        let bestFrame = nbFrames - 1;
        let bestScore = Number.POSITIVE_INFINITY;
        for (let frame = searchStart; frame < nbFrames; frame += 1) {
            const score = this.policy.getFrameScore(
                AudioPhraseSplitPointFinder.getRootMeanSquare(storedFrames[frame].samples),
                storedFrames[frame].isVoiced,
            );
            if (score < bestScore) {
                bestScore = score;
                bestFrame = frame;
            }
        }

        return bestFrame + 1;
    }

    private getFrameMs(): number {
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
