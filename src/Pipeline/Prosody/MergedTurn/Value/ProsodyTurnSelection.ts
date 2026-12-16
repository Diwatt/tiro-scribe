import type { SpeechTurn } from '@/Entity/SpeechTurn';

/** The attributed turns reliable enough for the prosody measures, plus how many were excluded. */
export class ProsodyTurnSelection {
    public constructor(
        public readonly retainedTurns: readonly SpeechTurn[],
        public readonly nbExcludedTurns: number,
    ) {}
}
