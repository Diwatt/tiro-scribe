import type { SpeechTurn } from '@/Entity/SpeechTurn';
import type { SpokenPhrase } from '@/Entity/SpokenPhrase';

/**
 * SpeechAct - one speaking turn after the adjacent same-speaker ASR segments
 * were merged: the bounds span the whole speaking act, the phrases are the vad
 * runs linked to it, and isRetained marks whether the attribution was reliable.
 */
export class SpeechAct {
    public constructor(
        public readonly speakerLabel: string,
        public readonly startTime: number,
        public readonly endTime: number,
        public readonly turns: readonly SpeechTurn[],
        public readonly isRetained: boolean,
        public readonly phrases: readonly SpokenPhrase[] = [],
    ) {}

    public getDurationMs(): number {
        return Math.max(0, this.endTime - this.startTime);
    }

    public withPhrases(phrases: readonly SpokenPhrase[]): SpeechAct {
        return new SpeechAct(this.speakerLabel, this.startTime, this.endTime, this.turns, this.isRetained, phrases);
    }
}
