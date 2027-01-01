import type { CollatedWord } from './CollatedWord';
import type { ReferenceTurn } from './ReferenceTurn';
import type { TrackSignal } from './TrackSignal';
import { TurnAgreement } from './TurnAgreement';
import type { VariantReading } from './VariantReading';

/**
 * CollatedTurn - one reference turn carrying the tracks' signal: the reference
 * and its diarization fields come through unchanged, and each track adds dated
 * words, coverage, confidence and the bounded divergence the arbitration reads.
 */
export class CollatedTurn {
    public constructor(
        public readonly reference: ReferenceTurn,
        public readonly words: readonly CollatedWord[],
        public readonly variantReadings: readonly VariantReading[],
        public readonly signals: readonly TrackSignal[],
    ) {}

    /** The turn's verdict: agreed when every track that spoke agrees, divergent
     * as soon as one disagrees, reference-only when no track spoke. */
    public getAgreement(): TurnAgreement {
        if (this.signals.every((signal) => signal.agreement === TurnAgreement.ReferenceOnly)) {
            return TurnAgreement.ReferenceOnly;
        }
        if (this.signals.some((signal) => signal.agreement === TurnAgreement.Divergent)) {
            return TurnAgreement.Divergent;
        }

        return TurnAgreement.Agreed;
    }
}
