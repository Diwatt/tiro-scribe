/** The first and last date labels of a set of encounters. */
export class SubjectDateRange {
    public constructor(
        public readonly firstLabel: string,
        public readonly lastLabel: string,
    ) {}

    public isSingleDay(): boolean {
        return this.firstLabel === this.lastLabel;
    }
}
