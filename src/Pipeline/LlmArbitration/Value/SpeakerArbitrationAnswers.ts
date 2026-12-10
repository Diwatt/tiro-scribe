import type { SpeakerArbitrationDecision } from './SpeakerArbitrationDecision';
import type { SpeakerArbitrationSplitDecision } from './SpeakerArbitrationSplitDecision';

/**
 * SpeakerArbitrationAnswers - what the LLM answered across every request of one
 * encounter: the parsed relabels and splits, and the number of answers rejected
 * by the strict parser (status quo for those groups).
 */
export class SpeakerArbitrationAnswers {
    public constructor(
        public readonly decisions: readonly SpeakerArbitrationDecision[],
        public readonly splits: readonly SpeakerArbitrationSplitDecision[],
        public readonly nbRejectedRequests: number,
    ) {}
}
