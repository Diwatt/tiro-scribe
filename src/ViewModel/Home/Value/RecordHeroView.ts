/** The record hero content: the start call to action, or the reason recording stays blocked. */
export class RecordHeroView {
    public constructor(
        public readonly isLocked: boolean,
        public readonly title: string,
        public readonly detail: string,
    ) {}
}
