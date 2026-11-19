import type { PaceNote } from './PaceNote';
import type { TurnCue } from './TurnCue';

/** Timing cues attached to a speech turn: what preceded it, its pace, whether it was cut off. */
export class TurnTiming {
    public static readonly NONE = new TurnTiming(null, null, false);

    private constructor(
        public readonly cue: TurnCue | null,
        public readonly pace: PaceNote | null,
        public readonly isInterrupted: boolean,
    ) {}

    public static create(cue: TurnCue | null, pace: PaceNote | null = null, isInterrupted = false): TurnTiming {
        return new TurnTiming(cue, pace, isInterrupted);
    }

    public static createInterrupted(): TurnTiming {
        return new TurnTiming(null, null, true);
    }
}
