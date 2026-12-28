/** One plotted point of a patient's voice history, in the app wording. */
export class VoiceHistoryPointFormatter {
    public constructor(
        public readonly encounterId: string,
        public readonly dateLabel: string,
        public readonly value: number | null,
        public readonly valueLabel: string,
        public readonly isOutOfHabit: boolean,
        public readonly isExcluded: boolean,
        public readonly exclusionReasonLabel: string | null,
        public readonly isCurrentEncounter: boolean,
    ) {}
}
