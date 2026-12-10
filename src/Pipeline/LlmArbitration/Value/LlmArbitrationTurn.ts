import type { SpeechTurn } from '@/Entity/SpeechTurn';
import type { LlmArbitrationMotive } from './LlmArbitrationMotive';

/**
 * LlmArbitrationTurn - one turn of a request with the motive the classifier
 * found. A motive means the acoustic evidence already doubts the label; null
 * means the diarization trusts it. Both may be relabelled, but not on the same
 * proof: see isCandidate().
 */
export class LlmArbitrationTurn {
    public constructor(
        public readonly turn: SpeechTurn,
        public readonly motive: LlmArbitrationMotive | null,
    ) {}

    /**
     * Whether acoustic evidence already backs a relabel: such a turn needs only
     * the LLM's decision. A turn without a motive may still flip - that is how a
     * purely semantic inconsistency reaches the transcript - but only on an
     * explicit semantic rule confirmed across overlapping groups, never on
     * suspicion alone.
     */
    public isCandidate(): boolean {
        return this.motive !== null;
    }
}
