import { VoiceVerdict } from './VoiceVerdict';

/** UnmeasuredVoice - the encounter's voice report is not readable: analysis pending or read failed. */
export class UnmeasuredVoice {
    public readonly verdict = VoiceVerdict.Unmeasured;
}
