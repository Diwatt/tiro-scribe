import { SynthesisPhase } from '../../Value/SynthesisPhase';
import type { AnswerSentence } from './AnswerSentence';
import type { SourceView } from './SourceView';

/** The written answer: its sentences, each resting on a source, then the sources. Never saved. */
export class AnswerView {
    public readonly kind = SynthesisPhase.Answer;

    public constructor(
        public readonly sentences: readonly AnswerSentence[],
        public readonly sources: readonly SourceView[],
    ) {}
}
