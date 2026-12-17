import type { ProsodyMeasureKind, ShiftDirection } from '@/Pipeline';
import { RecentMark } from '@/Components/Kit';
import type { VoiceAspect } from './VoiceAspect';
import type { VoiceGapLevel } from './VoiceGapLevel';

/** One measure out of the patient's habit, as the Voice tab shows it: usual value, today's value, gap level. */
export class VoiceChange {
    public constructor(
        public readonly kind: ProsodyMeasureKind,
        public readonly aspect: VoiceAspect,
        public readonly direction: ShiftDirection,
        public readonly value: number,
        public readonly usualValue: number,
        public readonly habitLow: number,
        public readonly habitHigh: number,
        public readonly robustZScore: number,
        public readonly gapRatio: number,
        public readonly level: VoiceGapLevel,
        public readonly nbEncounters: number,
        public readonly recent: readonly RecentMark[],
    ) {}

    public getNbRecentOut(): number {
        return this.recent.filter((mark) => mark === RecentMark.OutOfRange).length;
    }
}
