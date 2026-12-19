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

    /** Weight of the intensity level: voiced frames when pitch measured them, else the turn duration. */
    public getIntensityWeight(): number {
        return this.isIntensityOnly() ? this.getDurationMs() : this.getVoicedFrameWeight();
    }

    public getVoicedFrameWeight(): number {
        return this.row.getNbFrames() * this.row.getVoicedRatio();
    }

    /** True for a therapist row that carries an RMS level but no pitch frame. */
    public isIntensityOnly(): boolean {
        return !this.isMeasured() && this.row.getAverageIntensityDbfs() !== 0;
    }

    public isMeasured(): boolean {
        return this.row.getNbFrames() > 0;
    }

    public isVoiced(): boolean {
        return this.isMeasured() && this.row.getVoicedRatio() > 0;
    }
}
