import type { VoiceHistoryTone } from './VoiceHistoryTone';

/** One encounter and its voice measure, plotted in the patient voice history. */
export class MeasuredEncounterView {
    public constructor(
        public readonly encounterId: string,
        public readonly dateLabel: string,
        public readonly value: number | null,
        public readonly valueLabel: string,
        public readonly tone: VoiceHistoryTone,
        public readonly exclusionReasonLabel: string | null,
        public readonly isCurrentEncounter: boolean,
    ) {}
}
