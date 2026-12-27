import { VoiceReadingVerdict } from './VoiceReadingVerdict';

/** No prosody measured for this encounter yet: the analysis has not run or found no patient speech. */
export class UnavailableVoiceReading {
    public readonly verdict = VoiceReadingVerdict.Unavailable;
}
