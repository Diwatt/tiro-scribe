import { VoiceComparisonVerdict } from './VoiceComparisonVerdict';

/** The encounter is still in the pipeline: its voice analysis has not landed yet. */
export class ProcessingVoiceView {
    public readonly verdict = VoiceComparisonVerdict.Processing;
}
