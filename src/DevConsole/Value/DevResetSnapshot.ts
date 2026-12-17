/** Where the Reset button stands: idle, awaiting the explicit confirmation, wiping, or failed. */
export enum DevResetPhase {
    Idle = 'idle',
    Confirming = 'confirming',
    Running = 'running',
    Failed = 'failed',
}

/** The Reset card's state: its phase and the last outcome. */
export class DevResetSnapshot {
    public constructor(
        public readonly phase: DevResetPhase = DevResetPhase.Idle,
        public readonly error: string | null = null,
        public readonly nbDeletedFiles: number | null = null,
    ) {}
}
