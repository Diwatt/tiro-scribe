/** Wall-clock cost of encrypting audio to a .dat file and reading it back decrypted. Not part of any RTF. */
export class EncryptionRoundTripTiming {
    public constructor(
        public readonly audioDurationMs: number,
        public readonly encryptMs: number,
        public readonly decryptMs: number,
        public readonly nbBytes: number,
    ) {}
}
