import type { FusionTurn } from './FusionTurn';
import type { Track } from './Track';
import type { TurnAgreement } from './TurnAgreement';

/**
 * FusionTranscript - the whole fused transcript of one encounter: the reference
 * turns enriched with every track, the reference identity it was aligned
 * against, the declared tracks and the locale. The counts are derived on
 * demand, never stored.
 */
export class FusionTranscript {
    public constructor(
        public readonly turns: readonly FusionTurn[],
        public readonly referenceSourceId: string,
        public readonly tracks: readonly Track[],
        public readonly locale: string,
    ) {}

    public getCountOf(agreement: TurnAgreement): number {
        let total = 0;
        for (const turn of this.turns) {
            if (turn.getAgreement() === agreement) {
                total += 1;
            }
        }

        return total;
    }
}
