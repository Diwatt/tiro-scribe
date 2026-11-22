/** A labelled value shown in a fact grid (e.g. "First encounter" / "11 March"). */
export class Fact {
    public constructor(
        public readonly label: string,
        public readonly value: string,
    ) {}
}
