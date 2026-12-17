import { VoiceReadingVerdict } from './VoiceReadingVerdict';

/** The encounter is still in the pipeline: its voice analysis has not landed yet. */
export class ProcessingVoiceReading {
    public readonly verdict = VoiceReadingVerdict.Processing;
}
