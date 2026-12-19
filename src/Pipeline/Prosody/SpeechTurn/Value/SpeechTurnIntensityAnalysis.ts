import type { IntensitySummary } from './IntensitySummary';
import { SpeechTurnProsodyMode } from './SpeechTurnProsodyMode';
import type { SpeechTurnProsodyTiming } from './SpeechTurnProsodyTiming';

/** Light analysis of one therapist turn: the RMS intensity summary and its timing. */
export class SpeechTurnIntensityAnalysis {
    public readonly mode = SpeechTurnProsodyMode.RmsOnly;

    public constructor(
        public readonly intensity: IntensitySummary,
        public readonly timing: SpeechTurnProsodyTiming,
    ) {}
}
