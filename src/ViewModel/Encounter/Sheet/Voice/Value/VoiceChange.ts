import { type ProsodyMeasureKind, RecentMark } from '@/Pipeline';
import type { HabitReference } from './HabitReference';
import type { HabitShift } from './HabitShift';
import type { VoiceAspect } from './VoiceAspect';

/** One measure out of the patient's habit, as the Voice tab shows it: usual value, today's value, gap level. */
export class VoiceChange {
    public constructor(
        public readonly kind: ProsodyMeasureKind,
        public readonly aspect: VoiceAspect,
        public readonly habit: HabitReference,
        public readonly shift: HabitShift,
        public readonly nbEncounters: number,
        public readonly recent: readonly RecentMark[],
    ) {}

    public getNbRecentOut(): number {
        return this.recent.filter((mark) => mark === RecentMark.OutOfRange).length;
    }
}
