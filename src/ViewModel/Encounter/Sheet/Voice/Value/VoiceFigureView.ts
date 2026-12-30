/** A change in figures: the usual value, today's value and their unit, ready to show. */
export class VoiceFigureView {
    public constructor(
        public readonly usual: string,
        public readonly value: string,
        public readonly unit: string,
    ) {}
}
