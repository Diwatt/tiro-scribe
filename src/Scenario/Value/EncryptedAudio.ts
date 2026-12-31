/** One encrypted scenario recording in the vault format, with the audio duration it carries. */
export class EncryptedAudio {
    public constructor(
        public readonly encryptedPath: string,
        public readonly durationMs: number,
    ) {}
}
