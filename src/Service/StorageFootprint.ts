/** Bytes Tiro keeps on disk, split by what holds them. */
export class StorageFootprint {
    public constructor(
        public readonly audioBytes: number,
        public readonly databaseBytes: number,
        public readonly modelBytes: number,
    ) {}

    public getTotalBytes(): number {
        return this.audioBytes + this.databaseBytes + this.modelBytes;
    }
}
