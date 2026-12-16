import type { SpeechTurn } from '@/Entity/SpeechTurn';
import type { TurnProsodyMetrics } from '@/Entity/TurnProsodyMetrics';

/** One attributed speech turn paired with its persisted prosody measure. */
export class ProsodyTurn {
    public readonly nbSyllables: number | null;

    public constructor(
        public readonly turn: SpeechTurn,
        public readonly row: TurnProsodyMetrics,
    ) {
        this.nbSyllables = row.getNbSyllables();
    }

    public getDurationMs(): number {
        return Math.max(0, this.turn.endTime - this.turn.startTime);
    }

    public getVoicedFrameWeight(): number {
        return this.row.getNbFrames() * this.row.getVoicedRatio();
    }

    public isMeasured(): boolean {
        return this.row.getNbFrames() > 0;
    }

    public isVoiced(): boolean {
        return this.isMeasured() && this.row.getVoicedRatio() > 0;
    }
}
