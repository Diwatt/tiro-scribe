import { AudioCutterPolicy } from './Value/AudioCutterPolicy';
import type { AudioPhraseFrame } from './Value/AudioPhraseFrame';
import { AudioPhraseSilenceRun } from './Value/AudioPhraseSilenceRun';

/**
 * AudioPhraseSplitPointFinder - where to split a spoken phrase that outgrew the
 * frozen ASR input: the longest micro-pause of the policy search window, or the
 * quietest frame (voiced frames never win), bounded by the policy max phrase.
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
        this.searchFrames = Math.ceil(policy.tuning.energySearchMs / this.getFrameMs());
        this.minTailFrames = Math.floor(policy.minCutTailMs / this.getFrameMs());
        this.nbMaxFrames = Math.floor(this.toSamples(policy.maxRunMs) / windowSamples);
    }

    public getNbFramesBeforeCut(storedFrames: readonly AudioPhraseFrame[]): number {
        const nbFrames = Math.min(storedFrames.length, this.nbMaxFrames);
        const searchStart = Math.max(this.minTailFrames, nbFrames - this.searchFrames);
        if (this.policy.tuning.microPauseMinFrames > 0) {
            const pauseCut = this.getPauseCut(storedFrames, nbFrames, searchStart);
            if (pauseCut !== null) {
                return pauseCut;
            }
        }

        const fallbackSearchFrames = Math.ceil(AudioCutterPolicy.DEFAULT_ENERGY_SEARCH_MS / this.getFrameMs());
        const fallbackSearchStart = Math.max(this.minTailFrames, nbFrames - fallbackSearchFrames);

        return this.getQuietestCut(storedFrames, nbFrames, Math.max(searchStart, fallbackSearchStart));
    }

    private getPauseCut(
        storedFrames: readonly AudioPhraseFrame[],
        nbFrames: number,
        searchStart: number,
    ): number | null {
        const searchRuns = this.getSilenceRuns(storedFrames, nbFrames).filter((run) => run.endFrame >= searchStart);
        if (searchRuns.length === 0) {
            return null;
        }
        const pauseRuns = searchRuns.filter((run) => run.isLongEnoughFor(this.policy.tuning.microPauseMinFrames));
        const candidates = pauseRuns.length > 0 ? pauseRuns : searchRuns;

        return this.getLongestRun(candidates).endFrame + 1;
    }

    private getSilenceRuns(
        storedFrames: readonly AudioPhraseFrame[],
        nbFrames: number,
    ): readonly AudioPhraseSilenceRun[] {
        const runs: AudioPhraseSilenceRun[] = [];
        let runStartFrame: number | null = null;
        for (let frame = 0; frame < nbFrames; frame += 1) {
            if (!storedFrames[frame].isVoiced) {
                runStartFrame = runStartFrame ?? frame;
                continue;
            }
            if (runStartFrame !== null) {
                runs.push(new AudioPhraseSilenceRun(runStartFrame, frame - 1));
                runStartFrame = null;
            }
        }
        if (runStartFrame !== null) {
            runs.push(new AudioPhraseSilenceRun(runStartFrame, nbFrames - 1));
        }

        return runs;
    }

    private getLongestRun(runs: readonly AudioPhraseSilenceRun[]): AudioPhraseSilenceRun {
        return runs.reduce((best, candidate) => (candidate.isLongerOrLaterThan(best) ? candidate : best));
    }

    private getQuietestCut(
        storedFrames: readonly AudioPhraseFrame[],
        nbFrames: number,
        searchStart: number,
    ): number {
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
