/** The record hero content: active start prompt, or the reason recording stays blocked. */
export class RecordHeroReading {
    public constructor(
        public readonly isLocked: boolean,
        public readonly title: string,
        public readonly detail: string,
    ) {}
}
