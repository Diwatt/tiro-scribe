import type { SpeakerArbitrationDecision } from './SpeakerArbitrationDecision';

/**
 * SpeakerArbitrationAnswers - what the LLM answered across every request of one
 * encounter: the accepted decisions and the number of answers rejected by the
 * strict parser (status quo for those groups).
 */
export class SpeakerArbitrationAnswers {
    public constructor(
        public readonly decisions: readonly SpeakerArbitrationDecision[],
        public readonly nbRejectedRequests: number,
    ) {}
}
