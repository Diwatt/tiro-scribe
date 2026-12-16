import { PauseInterval } from '../../MergedTurn/Value/PauseInterval';
import { VoicedInterval } from './VoicedInterval';

/**
 * VoiceActivityTrace - the voiced runs of one encounter on the Silero 32 ms grid,
 * serialized as [startMs, endMs] pairs. It answers the phonation, pause and
 * exchange queries without depending on the ASR phrase blocks.
 */
export class VoiceActivityTrace {
    public constructor(public readonly intervals: readonly VoicedInterval[]) {}

    public static fromJson(raw: readonly (readonly number[])[] | null): VoiceActivityTrace {
        const intervals: VoicedInterval[] = [];
        if (raw !== null) {
            for (const pair of raw) {
                const startMs = pair[0];
                const endMs = pair[1];
                if (startMs === undefined || endMs === undefined || endMs <= startMs) {
                    continue;
                }
                intervals.push(new VoicedInterval(startMs, endMs));
            }
        }
        intervals.sort((first, second) => first.startMs - second.startMs || first.endMs - second.endMs);

        return new VoiceActivityTrace(intervals);
    }

    public getFirstVoicedStartMsIn(startMs: number, endMs: number): number | null {
        for (const interval of this.intervals) {
            if (!VoiceActivityTrace.isIntervalOwnedByRange(interval, startMs, endMs)) {
                continue;
            }

            return interval.startMs;
        }

        return null;
    }

    public getLastVoicedEndMsIn(startMs: number, endMs: number): number | null {
        let lastEndMs: number | null = null;
        for (const interval of this.intervals) {
            if (!VoiceActivityTrace.isIntervalOwnedByRange(interval, startMs, endMs)) {
                continue;
            }
            lastEndMs = interval.endMs;
        }

        return lastEndMs;
    }

    public getPausesIn(startMs: number, endMs: number): PauseInterval[] {
        const clipped = this.getClippedIntervalsIn(startMs, endMs);
        const pauses: PauseInterval[] = [];
        for (let index = 1; index < clipped.length; index++) {
            const previous = clipped[index - 1] as VoicedInterval;
            const current = clipped[index] as VoicedInterval;
            if (current.startMs > previous.endMs) {
                pauses.push(new PauseInterval(previous.endMs, current.startMs));
            }
        }

        return pauses;
    }

    public getVoicedMsIn(startMs: number, endMs: number): number {
        let voicedMs = 0;
        for (const interval of this.getClippedIntervalsIn(startMs, endMs)) {
            voicedMs += interval.getDurationMs();
        }

        return voicedMs;
    }

    public toJson(): [number, number][] {
        return this.intervals.map((interval) => [interval.startMs, interval.endMs]);
    }

    private getClippedIntervalsIn(startMs: number, endMs: number): VoicedInterval[] {
        const clipped: VoicedInterval[] = [];
        for (const interval of this.intervals) {
            if (interval.startMs >= endMs) {
                break;
            }
            if (interval.endMs <= startMs) {
                continue;
            }
            const clippedStartMs = Math.max(interval.startMs, startMs);
            const clippedEndMs = Math.min(interval.endMs, endMs);
            if (clippedEndMs > clippedStartMs) {
                clipped.push(new VoicedInterval(clippedStartMs, clippedEndMs));
            }
        }

        return clipped;
    }

    /** An interval belongs to the merged turn containing its temporal centre; a Whisper jitter on the boundary never hands it to both sides. */
    private static isIntervalOwnedByRange(interval: VoicedInterval, startMs: number, endMs: number): boolean {
        const centerMs = (interval.startMs + interval.endMs) / 2;

        return centerMs >= startMs && centerMs < endMs;
    }
}
