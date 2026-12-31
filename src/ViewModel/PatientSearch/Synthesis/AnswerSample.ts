import { Container } from '@/Core/Container';
import { Localization } from '@/Localization';
import { AnswerSentence } from './Value/AnswerSentence';
import type { Basis } from './Value/Basis';

/*
 * ==========================================================================
 * TODO(data) - THE SYNTHESIS IS A SAMPLE (DESIGN.md 2.8 lot B, frames G7)
 * --------------------------------------------------------------------------
 * Missing: the on-device generation from passages or summaries, its real
 * steps, its cancellation, and the medical-device opinion that must come
 * before any delivery. Also missing: which encounters have a summary, whether
 * an analysis holds the model, whether the summary model is installed.
 * What is real here: the basis and the sources. What is invented: the text.
 * To plug: replace the two durations and write() by the engine in
 * StageState, publish ObstacleKind.Busy / ModelMissing / NoSummary / Failed
 * from the real device state, and show getSlowView() past one minute.
 * ==========================================================================
 */

/** AnswerSample - stands in for the synthesis engine in development builds. */
export class AnswerSample {
    public static readonly PREPARING_MS = 1_200;
    public static readonly WRITING_MS = 2_500;
    private static readonly NB_SENTENCES = 2;

    public constructor(private readonly localization: Localization) {}

    public write(basis: Basis): readonly AnswerSentence[] {
        const text = this.localization.getLL().synthesis.sampleSentence();

        return basis.sources
            .slice(0, AnswerSample.NB_SENTENCES)
            .map((_source, index) => new AnswerSentence(text, index + 1));
    }
}

Container.register(AnswerSample, () => new AnswerSample(Container.get(Localization)));
