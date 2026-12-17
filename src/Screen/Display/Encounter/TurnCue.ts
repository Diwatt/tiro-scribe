/** What happened just before a speech turn. */
export enum TurnCueKind {
    Overlap = 'overlap',
    ResponseDelay = 'responseDelay',
    Silence = 'silence',
}

/** Timing event shown between two speech turns: response delay, long silence or overlap. */
export class TurnCue {
    public static readonly NOTABLE_GAP_MS = 2000;

    public constructor(
        public readonly kind: TurnCueKind,
        public readonly durationMs: number,
    ) {}

    public isNotable(): boolean {
        if (this.kind === TurnCueKind.Overlap) {
            return true;
        }

        return this.durationMs > TurnCue.NOTABLE_GAP_MS;
    }
}
