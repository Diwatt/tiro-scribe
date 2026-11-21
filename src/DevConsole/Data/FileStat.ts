/** Path and size of a file on disk. */
export class FileStat {
    public constructor(
        public readonly path: string,
        public readonly sizeBytes: number,
    ) {}
}
