import type { ShiftDirection } from '@/Pipeline';
import type { VoiceGapLevel } from './VoiceGapLevel';

/** Today's value against the habit: which way it moved, the robust z-score of the
 * measure, the gap ratio and the level the gap reaches. */
export class HabitShift {
    public constructor(
        public readonly value: number,
        public readonly direction: ShiftDirection,
        public readonly robustZScore: number,
        public readonly gapRatio: number,
        public readonly level: VoiceGapLevel,
    ) {}
}
