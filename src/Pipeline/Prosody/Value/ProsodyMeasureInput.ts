import type { SpeechTurn } from '@/Entity/SpeechTurn';
import type { PauseSpan } from './PauseSpan';
import type { PitchSelection } from './PitchSelection';
import type { ProsodyTurn } from './ProsodyTurn';
import type { SpeechAct } from './SpeechAct';

/** Everything the encounter measure aggregator reads: retained turns, speech acts and vad pauses. */
export class ProsodyMeasureInput {
    public constructor(
        public readonly patientTurns: readonly ProsodyTurn[],
        public readonly therapistTurns: readonly ProsodyTurn[],
        public readonly pitchSelection: PitchSelection,
        public readonly attributedTurns: readonly SpeechTurn[],
        public readonly acts: readonly SpeechAct[],
        public readonly pauses: readonly PauseSpan[],
        public readonly spokenMs: number,
    ) {}
}
