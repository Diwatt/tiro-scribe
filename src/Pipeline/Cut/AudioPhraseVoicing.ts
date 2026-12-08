import type { AudioCutterPolicy } from './Value/AudioCutterPolicy';

/**
 * AudioPhraseVoicing - the open spoken phrase's voicing, one flag per frame:
 * did that frame hear speech (probability at or above the policy silence
 * threshold; padding frames count as unvoiced). It answers the
 * closing-boundary questions: does the phrase end in a silence gap long
 * enough to close it, and how many silent frames trail.
 */
export class AudioPhraseVoicing {
    private flags: boolean[] = [];
    private readonly gapFrames: number;

    public constructor(
        private readonly policy: AudioCutterPolicy,
        sampleRateHz: number,
        windowSamples: number,
    ) {
        const frameMs = (windowSamples / sampleRateHz) * 1000;
        this.gapFrames = Math.ceil(policy.speechGapMs / frameMs);
    }

    /** Whether the segment at the given index was voiced. */
    public isVoicedAt(segmentIndex: number): boolean {
        return this.flags[segmentIndex];
    }

    /** The voiced segments among the first nbFrames (the frames a flush commits). */
    public countVoicedThrough(nbFrames: number): number {
        let count = 0;
        const limit = Math.min(nbFrames, this.flags.length);
        for (let index = 0; index < limit; index += 1) {
            if (this.flags[index]) {
                count += 1;
            }
        }

        return count;
    }

    /** Padding segments (pre-roll) enter the phrase as non-voiced. */
    public markPadding(nbFrames: number): void {
        for (let index = 0; index < nbFrames; index += 1) {
            this.flags.push(false);
        }
    }

    public appendProbability(speechProbability: number): void {
        this.flags.push(speechProbability >= this.policy.silenceThreshold);
    }

    public hasClosingGap(): boolean {
        return this.getNbTrailingSilentFrames() >= this.gapFrames;
    }

    public getNbTrailingSilentFrames(): number {
        let count = 0;
        for (let index = this.flags.length - 1; index >= 0; index -= 1) {
            if (this.flags[index]) {
                break;
            }
            count += 1;
        }

        return count;
    }

    public keepFrom(nbFrames: number): void {
        this.flags = this.flags.slice(nbFrames);
    }

    public clear(): void {
        this.flags = [];
    }
}
