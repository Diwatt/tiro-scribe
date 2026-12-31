/** What the queue is doing as a whole, the banner's look. */
export enum QueueStatusKind {
    ActiveOnBattery = 'active-on-battery',
    ActiveOnCharge = 'active-on-charge',
    CoolingDown = 'cooling-down',
    Queued = 'queued',
    Retrying = 'retrying',
    WaitingForCharge = 'waiting-for-charge',
}

/** The banner of the queue screen: why the transcription runs or holds. */
export class QueueBannerView {
    public constructor(
        public readonly kind: QueueStatusKind,
        public readonly title: string,
        public readonly detail: string | null = null,
    ) {}

    public isActive(): boolean {
        return this.kind === QueueStatusKind.ActiveOnBattery || this.kind === QueueStatusKind.ActiveOnCharge;
    }
}
