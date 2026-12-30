import { EncounterVoiceVerdict } from './EncounterVoiceVerdict';

/** UnmeasuredVoice - the encounter's voice report is not readable: analysis pending or read failed. */
export class UnmeasuredVoice {
    public readonly verdict = EncounterVoiceVerdict.Unmeasured;
}
