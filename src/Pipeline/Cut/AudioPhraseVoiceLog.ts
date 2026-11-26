import type { AudioCutterPolicy } from './AudioCutterPolicy';

/**
 * AudioPhraseVoiceLog - the open spoken phrase's voice journal, one entry per
 * segment: did that segment hear speech (probability at or above the policy
 * silence threshold; padding segments count as silent). It answers the
 * closing-boundary questions: does the phrase end in a silence gap long enough
 * to close it, and how many silent segments trail.
 */
export class AudioPhraseVoiceLog {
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
