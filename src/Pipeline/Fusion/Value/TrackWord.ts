/**
 * TrackWord - one word as one source spelled it. The source is an open
 * identity (model or engine name), never a closed pair: the fusion compares a
 * reference with as many tracks as the device carries.
 */
export class TrackWord {
    public constructor(
        public readonly sourceId: string,
        public readonly text: string,
    ) {}
}
