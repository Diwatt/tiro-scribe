import { VoiceTabVerdict } from './VoiceTabVerdict';

/** The encounter is still in the pipeline: its voice analysis has not landed yet. */
export class ProcessingVoiceView {
    public readonly verdict = VoiceTabVerdict.Processing;
}
