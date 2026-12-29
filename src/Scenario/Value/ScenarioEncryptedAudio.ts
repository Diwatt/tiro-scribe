/** One encrypted scenario recording in the vault format, with the audio duration it carries. */
export class ScenarioEncryptedAudio {
    public constructor(
        public readonly encryptedPath: string,
        public readonly durationMs: number,
    ) {}
}
