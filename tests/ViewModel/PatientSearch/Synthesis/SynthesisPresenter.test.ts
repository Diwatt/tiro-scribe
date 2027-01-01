import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import { Localization } from '@/Localization';
import { DateFormatter } from '@/ViewModel/PatientSearch/DateFormatter';
import { SynthesisPresenter } from '@/ViewModel/PatientSearch/Synthesis/SynthesisPresenter';
import { AnswerSentence } from '@/ViewModel/PatientSearch/Synthesis/Value/AnswerSentence';
import { AnswerView } from '@/ViewModel/PatientSearch/Synthesis/Value/AnswerView';
import { Basis } from '@/ViewModel/PatientSearch/Synthesis/Value/Basis';
import { BasisKind } from '@/ViewModel/PatientSearch/Synthesis/Value/BasisKind';
import { BasisSource } from '@/ViewModel/PatientSearch/Synthesis/Value/BasisSource';
import { ObstacleKind } from '@/ViewModel/PatientSearch/Synthesis/Value/ObstacleKind';
import { UnavailableView } from '@/ViewModel/PatientSearch/Synthesis/Value/UnavailableView';
import { SynthesisPhase } from '@/ViewModel/PatientSearch/Value/SynthesisPhase';

dayjs.extend(utc);

const localization = new Localization();
const LL = localization.getLL();
const presenter = new SynthesisPresenter(localization, new DateFormatter(localization));
const PASSAGE = new BasisSource('enc-1', dayjs(), 134_000);
const SUMMARY = new BasisSource('enc-2', dayjs(), null);
const passages = (nbSources: number): Basis =>
    new Basis(BasisKind.Passages, 'work', Array.from({ length: nbSources }, () => PASSAGE));
const summaries = (nbSources: number): Basis =>
    new Basis(BasisKind.Summaries, '', Array.from({ length: nbSources }, () => SUMMARY));

describe('SynthesisPresenter', () => {
    it('names the passages it would start from and offers the summaries instead', () => {
        const view = presenter.getLaunchView(passages(4));

        expect(view.title).toBe(LL.synthesis.passagesTitle({ query: 'work' }));
        expect(view.basisLabel).toBe(LL.synthesis.basisPassageMany({ count: 4 }));
        expect(view.canUseSummaries).toBe(true);
        expect(presenter.getLaunchView(passages(1)).basisLabel).toBe(LL.synthesis.basisPassageOne());
    });

    it('names the summaries it would start from', () => {
        const view = presenter.getLaunchView(summaries(5));

        expect(view.title).toBe(LL.synthesis.recentTitle());
        expect(view.basisLabel).toBe(LL.synthesis.basisSummaryMany({ count: 5 }));
        expect(view.canUseSummaries).toBe(false);
        expect(presenter.getLaunchView(summaries(1)).basisLabel).toBe(LL.synthesis.basisSummaryOne());
    });

    it('keeps only the sentences that name a source, and the sources they use', () => {
        const basis = new Basis(BasisKind.Passages, 'work', [PASSAGE, SUMMARY, PASSAGE]);
        const view = presenter.getAnswerView(basis, [
            new AnswerSentence('First', 1),
            new AnswerSentence('Second', 2),
            new AnswerSentence('Unsupported', 0),
            new AnswerSentence('Unsupported', 4),
        ]) as AnswerView;

        expect(view.kind).toBe(SynthesisPhase.Answer);
        expect(view.sentences.map((sentence) => sentence.text)).toEqual(['First', 'Second']);
        expect(view.sources.map((source) => source.number)).toEqual([1, 2]);
        expect(view.sources.map((source) => source.placeLabel)).toEqual(['02:14', LL.synthesis.summarySource()]);
    });

    it('gives no answer when no sentence rests on a source', () => {
        const view = presenter.getAnswerView(passages(1), [new AnswerSentence('Unsupported', 2)]) as UnavailableView;

        expect(view.obstacle).toBe(ObstacleKind.Unsupported);
    });

    it('says what stays possible while it prepares and writes', () => {
        expect(presenter.getPreparingView(passages(1)).title).toBe(LL.synthesis.preparing());
        expect(presenter.getPreparingView(passages(1)).detail).toBe(LL.synthesis.keepReading());
        expect(presenter.getWritingView(summaries(1)).title).toBe(LL.synthesis.writing());
        expect(presenter.getWritingView(summaries(1)).detail).toBe(LL.synthesis.newSearchStops());
        expect(presenter.getSlowView().detail).toBe(LL.synthesis.slow());
    });

    it.each([
        [ObstacleKind.Busy, LL.synthesis.busy(), null],
        [ObstacleKind.Failed, LL.synthesis.failed(), LL.shell.retry()],
        [ObstacleKind.ModelMissing, LL.synthesis.modelMissing(), LL.patientSearch.openModels()],
        [ObstacleKind.NoSummary, LL.synthesis.noSummary(), null],
        [ObstacleKind.Unsupported, LL.synthesis.unsupported(), null],
    ])('words the %s obstacle', (obstacle, sentence, actionLabel) => {
        expect(presenter.getUnavailableView(obstacle)).toEqual(new UnavailableView(obstacle, sentence, actionLabel));
    });
});
