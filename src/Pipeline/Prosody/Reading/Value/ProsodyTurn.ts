import type { SpeechTurn } from '@/Entity/SpeechTurn';
import type { TurnProsodyMetrics } from '@/Entity/TurnProsodyMetrics';

/** One attributed speech turn paired with its persisted prosody measure. */
export class ProsodyTurn {
    public readonly nbSyllableNuclei: number | null;

    public constructor(
        public readonly turn: SpeechTurn,
        public readonly row: TurnProsodyMetrics,
    ) {
        this.nbSyllableNuclei = row.getNbSyllableNuclei();
    }

    public getDurationMs(): number {
        return Math.max(0, this.turn.endTime - this.turn.startTime);
    }
}
