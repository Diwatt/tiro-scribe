import type { VariantReading } from './VariantReading';
import type { CollatedWord } from './CollatedWord';
import type { TrackSignal } from './TrackSignal';
import { TurnAgreement } from './TurnAgreement';

/**
 * CollatedTurn - one reference turn carrying the tracks' signal: the text is the
 * reference's and is never rewritten, the diarization fields come through
 * unchanged, and each track adds dated words, coverage, confidence and the
 * bounded divergence the arbitration reads.
 */
export class CollatedTurn {
    public constructor(
        public readonly id: string,
        public readonly startMs: number,
        public readonly endMs: number,
        public readonly text: string,
        public readonly words: readonly CollatedWord[],
        public readonly variantReadings: readonly VariantReading[],
        public readonly speakerLabel: string,
        public readonly speakerConfidence: number | null,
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
