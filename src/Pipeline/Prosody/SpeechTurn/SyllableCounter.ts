import { Container } from '@/Core/Container';
import { Statistics } from '@/Math';

/**
 * SyllableCounter - language-independent syllable count on one turn's frame
 * levels relative to full scale and CREPE voicing (de Jong & Wempe): light
 * 3-frame smoothing, adaptive p99 - 25 dB threshold, local peaks that are
 * voiced, fall at least 2 dB after the previous accepted peak and stay 80 ms apart.
 * The levels are dBFS (decibels relative to full scale).
 */
export class SyllableCounter {
    public static readonly SMOOTHING_WINDOW = 3;
    public static readonly ADAPTIVE_DROP_DB = 25;
    public static readonly MIN_THRESHOLD_DBFS = -60;
    public static readonly MIN_DIP_DB = 2;
    public static readonly MIN_PEAK_SPACING_MS = 80;

    public count(
        levelsDbfs: readonly number[],
        voicedFrames: readonly boolean[],
        hopMs: number,
    ): number {
        if (levelsDbfs.length === 0 || hopMs <= 0) {
            return 0;
        }
        const smoothed = this.smoothLevels(levelsDbfs);
        const threshold = this.getThresholdOf(levelsDbfs);
        let nbSyllables = 0;
        let lastPeakIndex = -1;
        for (let index = 1; index < smoothed.length - 1; index++) {
            if (!this.isCandidateAt(smoothed, voicedFrames, index, threshold)) {
                continue;
            }
            if (!this.isSeparatedFromPreviousPeak(smoothed, index, lastPeakIndex, hopMs)) {
                continue;
            }
            nbSyllables += 1;
            lastPeakIndex = index;
        }

        return nbSyllables;
    }

    private getMinBetweenOf(levels: readonly number[], fromIndex: number, toIndex: number): number {
        let min = levels[toIndex] as number;
        for (let index = fromIndex + 1; index < toIndex; index++) {
            min = Math.min(min, levels[index] as number);
        }

        return min;
    }

    private getThresholdOf(levelsDbfs: readonly number[]): number {
        const peak = Statistics.getPercentileOf(levelsDbfs, 99);

        return Math.max(peak - SyllableCounter.ADAPTIVE_DROP_DB, SyllableCounter.MIN_THRESHOLD_DBFS);
    }

    private isCandidateAt(
        smoothed: readonly number[],
        voicedFrames: readonly boolean[],
        index: number,
        threshold: number,
    ): boolean {
        if (!this.isLocalPeakAt(smoothed, index)) {
            return false;
        }
        if ((smoothed[index] as number) < threshold) {
            return false;
        }

        return this.isVoicedAround(voicedFrames, index);
    }

    private isLocalPeakAt(levels: readonly number[], index: number): boolean {
        const current = levels[index] as number;
        const previous = levels[index - 1] as number;
        const next = levels[index + 1] as number;

        return current >= previous && current > next;
    }

    private isSeparatedFromPreviousPeak(
        smoothed: readonly number[],
        index: number,
        lastPeakIndex: number,
        hopMs: number,
    ): boolean {
        if (lastPeakIndex < 0) {
            return true;
        }
        if ((index - lastPeakIndex) * hopMs < SyllableCounter.MIN_PEAK_SPACING_MS) {
            return false;
        }
        const previousLevel = smoothed[lastPeakIndex] as number;
        const dipDb = previousLevel - this.getMinBetweenOf(smoothed, lastPeakIndex, index);

        return dipDb >= SyllableCounter.MIN_DIP_DB;
    }

    private isVoicedAround(voicedFrames: readonly boolean[], index: number): boolean {
        return (
            voicedFrames[index] === true ||
            voicedFrames[index - 1] === true ||
            voicedFrames[index + 1] === true
        );
    }

    private smoothLevels(levelsDbfs: readonly number[]): number[] {
        const halfWindow = Math.floor(SyllableCounter.SMOOTHING_WINDOW / 2);
        const smoothed: number[] = [];
        for (let index = 0; index < levelsDbfs.length; index++) {
            let sum = 0;
            let count = 0;
            for (let offset = -halfWindow; offset <= halfWindow; offset++) {
                const level = levelsDbfs[index + offset];
                if (level === undefined) {
                    continue;
                }
                sum += level;
                count += 1;
            }
            smoothed.push(sum / count);
        }

        return smoothed;
    }
}

Container.register(SyllableCounter, () => new SyllableCounter());
