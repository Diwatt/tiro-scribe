/** What a model answer holds, merged from every top-level object it split into:
 * the raw themes and the raw facts, still uncited. */
export class SummaryReplyPayload {
    public constructor(
        public readonly themes: readonly string[],
        public readonly facts: readonly string[],
    ) {}
}
