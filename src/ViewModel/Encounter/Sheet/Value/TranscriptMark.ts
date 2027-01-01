import { TurnTiming } from './TurnTiming';

/** The marks a transcript line carries beyond its words: its timing cues, the doubt
 * flag, its start position and the localized label of its cue. */
export class TranscriptMark {
    public static readonly NONE = new TranscriptMark(TurnTiming.NONE);

    public constructor(
        public readonly timing: TurnTiming,
        public readonly isUncertain = false,
        public readonly startMs = 0,
        public readonly cueLabel: string | null = null,
    ) {}
}
