/**
 * RecordedFile - one recorded file found on disk: where it lies and the size
 * it occupies. The boot sweep reads these to shred the files no encounter
 * references anymore.
 */
export class RecordedFile {
    public constructor(
        public readonly path: string,
        public readonly sizeBytes: number,
    ) {}
}
