import type { FileStat } from './FileStat';

/** A raw audio file encrypted to the app's .dat format, with its audio duration. */
export class AudioEncryptionResult {
    public constructor(
        public readonly source: FileStat,
        public readonly encrypted: FileStat,
        public readonly durationMs: number,
    ) {}

    public getSummary(): string {
        const durationSeconds = Math.round(this.durationMs / 1000);

        return `${this.source.sizeBytes} bytes → ${this.encrypted.sizeBytes} bytes (${durationSeconds}s)`;
    }
}
