import { VoiceComparisonVerdict } from './VoiceComparisonVerdict';

/** No prosody measured for this encounter yet: the analysis has not run or found no patient speech. */
export class UnavailableVoiceView {
    public readonly verdict = VoiceComparisonVerdict.Unavailable;
}
