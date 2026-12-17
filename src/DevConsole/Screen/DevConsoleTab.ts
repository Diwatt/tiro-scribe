export enum DevConsoleTabKey {
    Setup = 'setup',
    Pipeline = 'pipeline',
    Bench = 'bench',
    E2e = 'e2e',
}

/** One tab of the dev console: its key, segmented-button label and header description. */
export class DevConsoleTab {
    public static readonly ALL: readonly DevConsoleTab[] = [
        new DevConsoleTab(
            DevConsoleTabKey.Setup,
            'Setup',
            'Prepare a run: enroll the therapist, arm the synthetic microphone, ingest fixtures, or wipe the database',
        ),
        new DevConsoleTab(
            DevConsoleTabKey.Pipeline,
            'Pipeline',
            'Step-by-step pipeline on one encounter, with its outcome per step and its JSON export',
        ),
        new DevConsoleTab(
            DevConsoleTabKey.Bench,
            'Bench',
            'On-device model benchmarks: ASR and Whisper timings (RTF), VAD/Pitch smoke test, two-voice diarization and calibration, LLM runtime',
        ),
        new DevConsoleTab(
            DevConsoleTabKey.E2e,
            'E2E',
            'E2E scenarios on the real pipeline: synthetic microphone, golden segments and transcripts, faked device state',
        ),
    ];

    private constructor(
        public readonly key: DevConsoleTabKey,
        public readonly label: string,
        public readonly description: string,
    ) {}

    public static getByKey(key: DevConsoleTabKey): DevConsoleTab {
        return DevConsoleTab.ALL.find((tab) => tab.key === key) ?? DevConsoleTab.ALL[0];
    }
}
