/** Whether the encounter's analysis runs now or waits in the queue. */
export enum AnalysisStatusKind {
    Active = 'active',
    Waiting = 'waiting',
}

/** One reading of the encounter's place in the queue: the wording the therapist reads. */
export class AnalysisStatusView {
    public constructor(
        public readonly kind: AnalysisStatusKind,
        public readonly title: string,
        public readonly detail: string | null = null,
    ) {}

    public isActive(): boolean {
        return this.kind === AnalysisStatusKind.Active;
    }
}
