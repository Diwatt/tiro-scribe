/** One named assertion of an E2E scenario: whether it passed and a human-readable detail. */
export class AssertionResult {
    public constructor(
        public readonly name: string,
        public readonly isPassed: boolean,
        public readonly detail: string,
    ) {}

    public withNamePrefix(prefix: string): AssertionResult {
        return new AssertionResult(`${prefix}.${this.name}`, this.isPassed, this.detail);
    }
}
