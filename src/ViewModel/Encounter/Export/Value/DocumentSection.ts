/** One titled part of an exported encounter document. */
export class DocumentSection {
    public constructor(
        public readonly title: string,
        public readonly body: string,
    ) {}
}
