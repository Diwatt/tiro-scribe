/** What the line under the encounter title says: a voice to confirm, or what the analysis still holds. */
export enum ProgressLineKind {
    ConfirmVoice = 'confirm-voice',
    Running = 'running',
    WaitingForCharge = 'waiting-for-charge',
    Paused = 'paused',
}

/** Where pressing the progress line leads. */
export enum ProgressLineAction {
    OpenIdentification = 'open-identification',
    OpenAnalysis = 'open-analysis',
}

/** The single line the encounter sheet shows under its title while something remains; its look follows its kind. */
export class ProgressLine {
    public constructor(
        public readonly kind: ProgressLineKind,
        public readonly title: string,
        public readonly detail: string | null = null,
        public readonly action: ProgressLineAction = ProgressLineAction.OpenAnalysis,
    ) {}

    public static confirmVoice(title: string): ProgressLine {
        return new ProgressLine(
            ProgressLineKind.ConfirmVoice,
            title,
            null,
            ProgressLineAction.OpenIdentification,
        );
    }

    public static paused(title: string, detail: string): ProgressLine {
        return new ProgressLine(ProgressLineKind.Paused, title, detail);
    }

    public static running(title: string, detail: string): ProgressLine {
        return new ProgressLine(ProgressLineKind.Running, title, detail);
    }

    public static waitingForCharge(title: string, detail: string): ProgressLine {
        return new ProgressLine(ProgressLineKind.WaitingForCharge, title, detail);
    }
}
