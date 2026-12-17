export enum DevConsoleTabKey {
    Psy = 'psy',
    Benchmark = 'benchmark',
    Ingest = 'ingest',
    E2e = 'e2e',
    Pipeline = 'pipeline',
    Export = 'export',
}

/** One tab of the dev console: its key, segmented-button label and header description. */
export class DevConsoleTab {
    public static readonly ALL: readonly DevConsoleTab[] = [
        new DevConsoleTab(
            DevConsoleTabKey.Psy,
            'Psy',
            'Voice ID: enroll the dev therapist from a recording segment, so encounters can be attributed to that voice',
        ),
        new DevConsoleTab(
            DevConsoleTabKey.Benchmark,
            'Benchmark',
            'On-device model benchmarks: ASR and Whisper timings (RTF), VAD/Pitch smoke test, spectrogram cost and parity, LLM runtime',
        ),
        new DevConsoleTab(
            DevConsoleTabKey.Ingest,
            'Ingest',
            'Fixtures: scan a device directory, encrypt raw audio to .dat files, seed encounters from them',
        ),
        new DevConsoleTab(
            DevConsoleTabKey.E2e,
            'E2E',
            'E2E scenarios on the real pipeline: synthetic microphone, golden segments and transcripts, faked device state',
        ),
        new DevConsoleTab(
            DevConsoleTabKey.Pipeline,
            'Pipeline',
            'Step-by-step pipeline: run one step of one encounter at a time and read its outcome in place',
        ),
        new DevConsoleTab(
            DevConsoleTabKey.Export,
            'Export',
            'Encounter export: phrase map and native speech-track statements as JSON, for on-device inspection',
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
