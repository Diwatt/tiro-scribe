import type { SpeechTurn } from '@/Entity/SpeechTurn';
import type { PauseSpan } from '../../Acts/Value/PauseSpan';
import type { SpeechAct } from '../../Acts/Value/SpeechAct';
import type { ArticulationSelection } from '../../Reading/Value/ArticulationSelection';
import type { PitchSelection } from '../../Reading/Value/PitchSelection';
import type { ProsodyTurn } from '../../Reading/Value/ProsodyTurn';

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
        public readonly articulationSelection: ArticulationSelection,
    ) {}
}
