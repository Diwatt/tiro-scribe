import type { AsrTimedText } from './AsrTimedText';

/** The aligned word timings and the turns they assemble into. */
export class AsrTurnResult {
    public constructor(
        public readonly words: readonly AsrTimedText[],
        public readonly turns: readonly AsrTimedText[],
    ) {}
}
