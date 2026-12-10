/** The three prompts of the runtime bench: a minimal one, the last encounter's
 * collation delta, and a realistic French dialogue window. */
export enum LlmBenchPromptKind {
    Delta = 'delta',
    Long = 'long',
    Short = 'short',
}

/**
 * LlmBenchPrompt - one prompt of the bench run: its role and the exact text
 * handed to the runner.
 */
export class LlmBenchPrompt {
    public constructor(
        public readonly kind: LlmBenchPromptKind,
        public readonly text: string,
    ) {}
}
