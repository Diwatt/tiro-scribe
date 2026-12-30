import type { EncounterProsodyComparison, VoiceHistory } from '@/Pipeline';
import { EncounterVoiceVerdict } from './EncounterVoiceVerdict';

/** MeasuredVoice - the encounter's prosody against the patient's habit and the patient's voice trajectory up to it. */
export class MeasuredVoice {
    public readonly verdict = EncounterVoiceVerdict.Measured;

    public constructor(
        public readonly prosody: EncounterProsodyComparison,
        public readonly history: VoiceHistory,
    ) {}
}
