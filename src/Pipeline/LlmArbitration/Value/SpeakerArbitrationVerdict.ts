import type { SpeakerArbitrationDecision } from './SpeakerArbitrationDecision';
import type { SpeakerArbitrationSplitDecision } from './SpeakerArbitrationSplitDecision';

/**
 * SpeakerArbitrationVerdict - what the cross-group consensus finally accepts for
 * one encounter: the relabels and the splits, never both on the same turn.
 */
export class SpeakerArbitrationVerdict {
    public constructor(
        public readonly decisions: readonly SpeakerArbitrationDecision[],
        public readonly splits: readonly SpeakerArbitrationSplitDecision[],
    ) {}
}
