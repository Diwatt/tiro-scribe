/** The missing pack panel: its title and the body naming where the pack belongs;
 * both are null once the pack is there. */
export class MissingPackView {
    public static readonly ABSENT = new MissingPackView(null, null);

    public constructor(
        public readonly title: string | null,
        public readonly body: string | null,
    ) {}

    public isShown(): boolean {
        return this.title !== null && this.body !== null;
    }
}
