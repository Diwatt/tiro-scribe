import type { AudioCutterPolicy } from './AudioCutterPolicy';

/**
 * AudioPhraseVoiceLog - the open spoken phrase's voice journal, one entry per
 * window: did that window hear speech (probability at or above the policy
 * silence threshold; padding windows count as silent). It answers the
 * closing-boundary questions: does the phrase end in a silence gap long enough
 * to close it, and how many silent windows trail.
 */
export class AudioPhraseVoiceLog {
    private flags: boolean[] = [];
    private readonly gapWindows: number;

    public constructor(
        private readonly policy: AudioCutterPolicy,
        sampleRateHz: number,
        windowSamples: number,
    ) {
        const windowMs = (windowSamples / sampleRateHz) * 1000;
        this.gapWindows = Math.ceil(policy.speechGapMs / windowMs);
    }

    /** Whether the window at the given index was voiced. */
    public isVoicedAt(windowIndex: number): boolean {
        return this.flags[windowIndex];
    }

    /** Padding windows (pre-roll) enter the phrase as non-voiced. */
    public markPadding(nbWindows: number): void {
        for (let index = 0; index < nbWindows; index += 1) {
            this.flags.push(false);
        }
    }

    public appendProbability(speechProbability: number): void {
        this.flags.push(speechProbability >= this.policy.silenceThreshold);
    }

    public hasClosingGap(): boolean {
        return this.getNbTrailingSilentWindows() >= this.gapWindows;
    }

    public getNbTrailingSilentWindows(): number {
        let count = 0;
        for (let index = this.flags.length - 1; index >= 0; index -= 1) {
            if (this.flags[index]) {
                break;
            }
            count += 1;
        }

        return count;
    }

    public keepFrom(nbWindows: number): void {
        this.flags = this.flags.slice(nbWindows);
    }

    public clear(): void {
        this.flags = [];
    }
}
