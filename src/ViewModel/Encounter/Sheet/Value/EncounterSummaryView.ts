/** The six situations the summary tab tells apart; one case, one message. */
export enum EncounterSummaryKind {
    Ready = 'ready',
    Preparing = 'preparing',
    WaitingForCharge = 'waiting-for-charge',
    OnDemand = 'on-demand',
    Failed = 'failed',
    NothingToSummarize = 'nothing',
}

/** The one action a summary case offers; the button style follows it. */
export enum EncounterSummaryAction {
    None = 'none',
    Prepare = 'prepare',
    PrepareNow = 'prepare-now',
    Retry = 'retry',
}

/** What the summary tab displays: one case of the six, its wording, the complete paragraphs and its action. */
export class EncounterSummaryView {
    public constructor(
        public readonly kind: EncounterSummaryKind,
        public readonly title: string | null = null,
        public readonly body: string | null = null,
        public readonly paragraphs: readonly string[] = [],
        public readonly actionLabel: string | null = null,
        public readonly action: EncounterSummaryAction = EncounterSummaryAction.None,
    ) {}

    public static failed(title: string, body: string, actionLabel: string): EncounterSummaryView {
        return new EncounterSummaryView(
            EncounterSummaryKind.Failed,
            title,
            body,
            [],
            actionLabel,
            EncounterSummaryAction.Retry,
        );
    }

    public static nothing(title: string, body: string | null = null): EncounterSummaryView {
        return new EncounterSummaryView(EncounterSummaryKind.NothingToSummarize, title, body);
    }

    public static onDemand(title: string, body: string, actionLabel: string): EncounterSummaryView {
        return new EncounterSummaryView(
            EncounterSummaryKind.OnDemand,
            title,
            body,
            [],
            actionLabel,
            EncounterSummaryAction.Prepare,
        );
    }

    public static preparing(title: string, body: string): EncounterSummaryView {
        return new EncounterSummaryView(EncounterSummaryKind.Preparing, title, body);
    }

    public static ready(origin: string, paragraphs: readonly string[]): EncounterSummaryView {
        return new EncounterSummaryView(EncounterSummaryKind.Ready, null, origin, paragraphs);
    }

    public static waitingForCharge(title: string, body: string, actionLabel: string): EncounterSummaryView {
        return new EncounterSummaryView(
            EncounterSummaryKind.WaitingForCharge,
            title,
            body,
            [],
            actionLabel,
            EncounterSummaryAction.PrepareNow,
        );
    }

    public hasAction(): boolean {
        return this.action !== EncounterSummaryAction.None;
    }

    /** The tab carries no ring once the summary is shown or there is nothing to summarize. */
    public isReady(): boolean {
        return this.kind === EncounterSummaryKind.Ready || this.kind === EncounterSummaryKind.NothingToSummarize;
    }

    /** Only "Prepare the summary" is the main action: the other cases are offered in outline. */
    public isActionPrimary(): boolean {
        return this.action === EncounterSummaryAction.Prepare;
    }
}
