import type { SpeechTurn } from '@/Entity/SpeechTurn';
import type { PauseInterval } from '../../MergedTurn/Value/PauseInterval';
import type { MergedTurn } from '../../MergedTurn/Value/MergedTurn';
import type { VoiceActivityTrace } from '../../Quality/Value/VoiceActivityTrace';
import type { ArticulationSelection } from '../../Reading/Value/ArticulationSelection';
import type { PitchSelection } from '../../Reading/Value/PitchSelection';
import type { ProsodyTurn } from '../../Reading/Value/ProsodyTurn';
import type { ResponseDelaySummary } from './ResponseDelaySummary';

/** Everything the encounter measure aggregator reads: retained turns, merged turns, pauses and prepared summaries. */
export class ProsodyMeasureInput {
    public constructor(
        public readonly patientTurns: readonly ProsodyTurn[],
        public readonly therapistTurns: readonly ProsodyTurn[],
        public readonly pitchSelection: PitchSelection,
        public readonly attributedTurns: readonly SpeechTurn[],
        public readonly mergedTurns: readonly MergedTurn[],
        public readonly pauses: readonly PauseInterval[],
        public readonly spokenMs: number,
        public readonly articulationSelection: ArticulationSelection,
        public readonly voiceActivityTrace: VoiceActivityTrace,
        public readonly responseDelay: ResponseDelaySummary | null,
    ) {}
}
