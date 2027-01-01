import type { CollatedTurn } from './CollatedTurn';
import type { Track } from './Track';
import type { TurnAgreement } from './TurnAgreement';

/**
 * CollatedTranscript - the whole collated transcript of one encounter: the reference
 * turns enriched with every track, the reference identity it was aligned
 * against, the declared tracks and the locale. The counts are derived on
 * demand, never stored.
 */
export class CollatedTranscript {
    public constructor(
        public readonly turns: readonly CollatedTurn[],
        public readonly referenceSourceId: string,
        public readonly tracks: readonly Track[],
        public readonly locale: string,
    ) {}

    public getCount(agreement: TurnAgreement): number {
        let total = 0;
        for (const turn of this.turns) {
            if (turn.getAgreement() === agreement) {
                total += 1;
            }
        }

        return total;
    }

    /** The same transcript restricted to the given turn ids: the tracks, the
     * reference identity and the locale stay, so it still formats as a delta. */
    public restrictTo(turnIds: ReadonlySet<string>): CollatedTranscript {
        return new CollatedTranscript(
            this.turns.filter((turn) => turnIds.has(turn.reference.id)),
            this.referenceSourceId,
            this.tracks,
            this.locale,
        );
    }
}
