/** The last encounter a subject's sheet puts forward: its id when one exists,
 * how long ago it was, its dated title and its summary text. */
export class LastEncounterView {
    public constructor(
        public readonly id: string | null,
        public readonly ago: string,
        public readonly title: string,
        public readonly summary: string,
    ) {}
}
