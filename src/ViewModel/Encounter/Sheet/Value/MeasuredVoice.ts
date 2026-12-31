import type { EncounterProsodyComparison, VoiceHistory } from '@/Pipeline';
import { VoiceVerdict } from './VoiceVerdict';

/** MeasuredVoice - the encounter's prosody against the patient's habit and the patient's voice trajectory up to it. */
export class MeasuredVoice {
    public readonly verdict = VoiceVerdict.Measured;

    public constructor(
        public readonly prosody: EncounterProsodyComparison,
        public readonly history: VoiceHistory,
    ) {}
}
