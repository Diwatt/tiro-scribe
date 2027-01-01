import type { SpeechTurn } from '@/Entity/SpeechTurn';

/**
 * SpeakerTurnLine - the consecutive turns of one speaker as the single prompt
 * line the summary reads: the wording joined once, the speaker named once, the
 * original turns kept whole so a block cut still falls between them.
 */
export class SpeakerTurnLine {
    public constructor(
        public readonly speakerLabel: string,
        public readonly turns: readonly SpeechTurn[],
    ) {}

    public getEndTime(): number {
        return this.turns[this.turns.length - 1]?.endTime ?? 0;
    }

    public getStartTime(): number {
        return this.turns[0]?.startTime ?? 0;
    }

    /** The line wording: the non-empty turn texts, joined by a single space. */
    public getText(): string {
        return this.turns
            .map((turn) => turn.text.trim())
            .filter((text) => text !== '')
            .join(' ');
    }
}
