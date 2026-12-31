import type { AnswerSentence } from './AnswerSentence';
import type { SourceView } from './SourceView';
import { StageKind } from './StageKind';

/** The written answer: its sentences, each resting on a source, then the sources. Never saved. */
export class AnswerView {
    public readonly kind = StageKind.Answer;

    public constructor(
        public readonly sentences: readonly AnswerSentence[],
        public readonly sources: readonly SourceView[],
    ) {}
}
