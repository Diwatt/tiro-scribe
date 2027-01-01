import { Container } from '@/Core/Container';
import { Localization } from '@/Localization';
import { TimecodeFormatter } from '../../Wording/TimecodeFormatter';
import { DateFormatter } from '../DateFormatter';
import { AnswerSentence } from './Value/AnswerSentence';
import { AnswerView } from './Value/AnswerView';
import type { Basis } from './Value/Basis';
import { BasisKind } from './Value/BasisKind';
import { LaunchView } from './Value/LaunchView';
import { ObstacleKind } from './Value/ObstacleKind';
import { ProgressView } from './Value/ProgressView';
import { SourceView } from './Value/SourceView';
import { UnavailableView } from './Value/UnavailableView';

/** SynthesisPresenter - words the on-demand synthesis (docs/DESIGN.md 2.8, lot B): its basis first, its sources last. */
export class SynthesisPresenter {
    public constructor(
        private readonly localization: Localization,
        private readonly dateFormatter: DateFormatter,
    ) {}

    /** Every sentence must name a source of the basis; without any left, there is no answer. */
    public getAnswerView(basis: Basis, sentences: readonly AnswerSentence[]): AnswerView | UnavailableView {
        const supported = sentences.filter(
            (sentence) => sentence.sourceNumber >= 1 && sentence.sourceNumber <= basis.sources.length,
        );
        if (supported.length === 0) {
            return this.getUnavailableView(ObstacleKind.Unsupported);
        }
        const Ll = this.localization.getLL();
        const usedNumbers = new Set(supported.map((sentence) => sentence.sourceNumber));
        const isYearShown = this.dateFormatter.isYearShown(basis.sources.map((source) => source.createdAt));

        return new AnswerView(
            supported,
            basis.sources
                .map(
                    (source, index) =>
                        new SourceView(
                            index + 1,
                            this.dateFormatter.getDateLabel(source.createdAt, isYearShown),
                            source.startMs === null
                                ? Ll.synthesis.summarySource()
                                : TimecodeFormatter.getTimecode(source.startMs),
                            source.encounterId,
                            source.startMs,
                        ),
                )
                .filter((source) => usedNumbers.has(source.number)),
        );
    }

    public getLaunchView(basis: Basis): LaunchView {
        const synthesis = this.localization.getLL().synthesis;
        const count = basis.sources.length;
        if (basis.kind === BasisKind.Passages) {
            return new LaunchView(
                synthesis.passagesTitle({ query: basis.query }),
                count === 1 ? synthesis.basisPassageOne() : synthesis.basisPassageMany({ count }),
                true,
            );
        }

        return new LaunchView(
            synthesis.recentTitle(),
            count === 1 ? synthesis.basisSummaryOne() : synthesis.basisSummaryMany({ count }),
            false,
        );
    }

    public getPreparingView(basis: Basis): ProgressView {
        return new ProgressView(this.localization.getLL().synthesis.preparing(), this.getProgressDetail(basis));
    }

    public getSlowView(): ProgressView {
        const synthesis = this.localization.getLL().synthesis;

        return new ProgressView(synthesis.writing(), synthesis.slow());
    }

    public getUnavailableView(obstacle: ObstacleKind): UnavailableView {
        const Ll = this.localization.getLL();
        switch (obstacle) {
            case ObstacleKind.Busy:
                return new UnavailableView(obstacle, Ll.synthesis.busy());
            case ObstacleKind.Failed:
                return new UnavailableView(obstacle, Ll.synthesis.failed(), Ll.shell.retry());
            case ObstacleKind.ModelMissing:
                return new UnavailableView(obstacle, Ll.synthesis.modelMissing(), Ll.patientSearch.openModels());
            case ObstacleKind.NoSummary:
                return new UnavailableView(obstacle, Ll.synthesis.noSummary());
            case ObstacleKind.Unsupported:
                return new UnavailableView(obstacle, Ll.synthesis.unsupported());
        }
    }

    public getWritingView(basis: Basis): ProgressView {
        return new ProgressView(this.localization.getLL().synthesis.writing(), this.getProgressDetail(basis));
    }

    private getProgressDetail(basis: Basis): string {
        const synthesis = this.localization.getLL().synthesis;

        return basis.kind === BasisKind.Passages ? synthesis.keepReading() : synthesis.newSearchStops();
    }
}

Container.register(
    SynthesisPresenter,
    () => new SynthesisPresenter(Container.get(Localization), Container.get(DateFormatter)),
);
