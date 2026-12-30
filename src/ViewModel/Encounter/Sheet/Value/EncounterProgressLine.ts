/** What the line under the encounter title says: a voice to confirm, or what the analysis still holds. */
export enum EncounterProgressLineKind {
    ConfirmVoice = 'confirm-voice',
    Running = 'running',
    WaitingForCharge = 'waiting-for-charge',
    Paused = 'paused',
}

/** Where pressing the progress line leads. */
export enum EncounterProgressAction {
    OpenIdentification = 'open-identification',
    OpenAnalysis = 'open-analysis',
}

/** The single line the encounter sheet shows under its title while something remains; its look follows its kind. */
export class EncounterProgressLine {
    public constructor(
        public readonly kind: EncounterProgressLineKind,
        public readonly title: string,
        public readonly detail: string | null = null,
        public readonly action: EncounterProgressAction = EncounterProgressAction.OpenAnalysis,
    ) {}

    public static confirmVoice(title: string): EncounterProgressLine {
        return new EncounterProgressLine(
            EncounterProgressLineKind.ConfirmVoice,
            title,
            null,
            EncounterProgressAction.OpenIdentification,
        );
    }

    public static paused(title: string, detail: string): EncounterProgressLine {
        return new EncounterProgressLine(EncounterProgressLineKind.Paused, title, detail);
    }

    public static running(title: string, detail: string): EncounterProgressLine {
        return new EncounterProgressLine(EncounterProgressLineKind.Running, title, detail);
    }

    public static waitingForCharge(title: string, detail: string): EncounterProgressLine {
        return new EncounterProgressLine(EncounterProgressLineKind.WaitingForCharge, title, detail);
    }
}
