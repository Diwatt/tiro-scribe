import type { SpeechTurnMerger } from '../../MergedTurn/SpeechTurnMerger';
import type { PitchTurnSelector } from '../PitchTurnSelector';
import type { ProsodyTurnMatcher } from '../ProsodyTurnMatcher';
import type { ProsodyTurnSelector } from '../ProsodyTurnSelector';

/**
 * TurnPreparation - the collaborators that ready the measured turns: the
 * attribution selection, the same-speaker merge, the match to the prosody rows
 * and the pitch filter.
 */
export class TurnPreparation {
    public constructor(
        public readonly turnSelector: ProsodyTurnSelector,
        public readonly turnMerger: SpeechTurnMerger,
        public readonly turnMatcher: ProsodyTurnMatcher,
        public readonly pitchSelector: PitchTurnSelector,
    ) {}
}
