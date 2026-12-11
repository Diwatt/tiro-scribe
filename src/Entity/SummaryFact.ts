/**
 * SummaryFact - one fact of an encounter summary, resolved from the model's `[n]`
 * citation to the turn it points at. The model only ever names a turn number:
 * the identifier, the bounds and the speaker label come from the transcript, so
 * a fact can never carry an invented timestamp.
 */
export class SummaryFact {
    public constructor(
        public readonly text: string,
        public readonly turnId: string,
        public readonly startTime: number,
        public readonly endTime: number,
        public readonly speakerLabel: string,
    ) {}
}
