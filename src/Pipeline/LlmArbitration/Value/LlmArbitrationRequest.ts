import type { LlmArbitrationTurn } from './LlmArbitrationTurn';

/**
 * LlmArbitrationRequest - one bounded window handed to the LLM arbitration: the
 * turns in reading order (context and overlap included), each with its motive,
 * the collation delta filtered to that window (null when every turn agrees) and
 * the locale. How many turns the whole split left out for budget lives on
 * LlmArbitrationSplit, never duplicated per request.
 */
export class LlmArbitrationRequest {
    public constructor(
        public readonly turns: readonly LlmArbitrationTurn[],
        public readonly deltaText: string | null,
        public readonly locale: string,
    ) {}
}
