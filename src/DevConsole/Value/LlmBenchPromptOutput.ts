import type { LlmBenchPromptKind } from './LlmBenchPrompt';

/**
 * LlmBenchPromptOutput - the generated text of one synthetic prompt, kept in the
 * bench archive. The encounter delta is never stored here: it carries session
 * content.
 */
export class LlmBenchPromptOutput {
    public constructor(
        public readonly kind: LlmBenchPromptKind,
        public readonly text: string,
    ) {}
}
