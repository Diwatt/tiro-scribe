import type { SpeechTurn } from '@/Entity/SpeechTurn';
import type { LlmArbitrationCandidate } from './LlmArbitrationCandidate';

/**
 * LlmArbitrationRequest - one bounded window handed to the LLM arbitration: the
 * turns in reading order (context included), the candidates among them, the
 * collation delta filtered to that window (null when every turn agrees) and the
 * locale. How many candidates the whole split left out for budget lives on
 * LlmArbitrationSplit, never duplicated per request.
 */
export class LlmArbitrationRequest {
    public constructor(
        public readonly candidates: readonly LlmArbitrationCandidate[],
        public readonly deltaText: string | null,
        public readonly locale: string,
        public readonly turns: readonly SpeechTurn[],
    ) {}
}
