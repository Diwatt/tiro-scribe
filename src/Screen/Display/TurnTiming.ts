import type { PaceNote } from './PaceNote';
import type { TurnCue } from './TurnCue';

/** Timing cues attached to a speech turn: what preceded it, its pace, whether it was cut off. */
export class TurnTiming {
    public static readonly NONE = new TurnTiming(null);

    public constructor(
        public readonly cue: TurnCue | null,
        public readonly pace: PaceNote | null = null,
        public readonly isInterrupted: boolean = false,
    ) {}

    public static createInterrupted(): TurnTiming {
        return new TurnTiming(null, null, true);
    }
}
