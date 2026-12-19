import type { SpeechTurnProsody } from './SpeechTurnProsody';
import { SpeechTurnProsodyMode } from './SpeechTurnProsodyMode';
import type { SpeechTurnProsodyTiming } from './SpeechTurnProsodyTiming';

/** Full analysis of one patient turn: the measured prosody and its per-stage timing. */
export class SpeechTurnProsodyAnalysis {
    public readonly mode = SpeechTurnProsodyMode.Full;

    public constructor(
        public readonly prosody: SpeechTurnProsody,
        public readonly timing: SpeechTurnProsodyTiming,
    ) {}
}
