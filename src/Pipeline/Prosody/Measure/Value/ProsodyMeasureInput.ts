import type { SpeechTurn } from '@/Entity/SpeechTurn';
import type { MergedTurn } from '../../MergedTurn/Value/MergedTurn';
import type { VoiceActivityTrace } from '../../Quality/Value/VoiceActivityTrace';
import type { PauseReading } from './PauseReading';
import type { ResponseDelaySummary } from './ResponseDelaySummary';
import type { SampleSelection } from './SampleSelection';
import type { SpeakerTurnMatch } from './SpeakerTurnMatch';

/** Everything the encounter measure aggregator reads: matched turns, merged turns, pauses and prepared samples. */
export class ProsodyMeasureInput {
    public constructor(
        public readonly speakerTurnMatch: SpeakerTurnMatch,
        public readonly sampleSelection: SampleSelection,
        public readonly attributedTurns: readonly SpeechTurn[],
        public readonly mergedTurns: readonly MergedTurn[],
        public readonly pauseReading: PauseReading,
        public readonly voiceActivityTrace: VoiceActivityTrace,
        public readonly responseDelay: ResponseDelaySummary | null,
    ) {}
}
