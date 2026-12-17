/** One slice of the storage usage bar. */
export class StorageShare {
    public constructor(
        public readonly label: string,
        public readonly size: string,
        public readonly megabytes: number,
        public readonly color: string,
    ) {}
}
