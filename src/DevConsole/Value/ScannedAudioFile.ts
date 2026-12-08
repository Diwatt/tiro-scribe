/** A raw audio file found by the directory scan, with its encrypted copy when one exists. */
export class ScannedAudioFile {
    public constructor(
        public readonly name: string,
        public readonly path: string,
        public readonly sizeBytes: number,
        public readonly encryptedPath: string | null,
        public readonly durationMs: number | null,
    ) {}

    public isEncrypted(): boolean {
        return this.encryptedPath != null;
    }

    public withEncryptedCopy(encryptedPath: string, durationMs: number): ScannedAudioFile {
        return new ScannedAudioFile(this.name, this.path, this.sizeBytes, encryptedPath, durationMs);
    }
}
