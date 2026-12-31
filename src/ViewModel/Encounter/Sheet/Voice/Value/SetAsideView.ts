/** The previous encounters that do not count: how many, and the latest one's date and reason. */
export class SetAsideView {
    public constructor(
        public readonly title: string,
        public readonly detail: string,
    ) {}
}
