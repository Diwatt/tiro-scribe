import { Container } from '@/Core/Container';
import type { Encounter } from '@/Entity';
import type { EvolutionSearchResult, PatientIndexPreparation, TranscriptSearchResult } from '@/Retrieval';
import { AskFormatter } from './AskFormatter';
import { EvolutionFormatter } from './EvolutionFormatter';
import { NoticeFormatter } from './NoticeFormatter';
import { PassageFormatter } from './PassageFormatter';
import type { AskView } from './Value/AskView';
import type { EvolutionView } from './Value/EvolutionView';
import type { NoticeView } from './Value/NoticeView';
import type { PassagesView } from './Value/PassagesView';
import type { PreparationView } from './Value/PreparationView';
import { PatientSearchScreenView } from './Value/PatientSearchScreenView';
import type { PatientSearchView } from './Value/PatientSearchView';

/**
 * PatientSearchPresenter - the wording of the subject search screen: turns the
 * loaded encounters and search results into the views and notices the screen
 * shows. Pure wording: no I/O, no live state.
 */
export class PatientSearchPresenter {
    public constructor(
        private readonly askFormatter: AskFormatter,
        private readonly evolutionFormatter: EvolutionFormatter,
        private readonly noticeFormatter: NoticeFormatter,
        private readonly passageFormatter: PassageFormatter,
    ) {}

    public getAskView(encounters: readonly Encounter[]): AskView {
        return this.askFormatter.getAskView(encounters);
    }

    public getEmptyView(nbEncounters: number): NoticeView {
        return this.noticeFormatter.getEmptyView(nbEncounters);
    }

    public getEvolutionView(
        question: string,
        result: EvolutionSearchResult,
        encountersById: ReadonlyMap<string, Encounter>,
    ): EvolutionView {
        return this.evolutionFormatter.getEvolutionView(question, result, encountersById);
    }

    public getFailureMessage(): string {
        return this.noticeFormatter.getFailureTitle();
    }

    public getFailureView(): NoticeView {
        return this.noticeFormatter.getFailureView();
    }

    public getModelUnavailableView(): NoticeView {
        return this.noticeFormatter.getModelUnavailableView();
    }

    public getPassagesView(
        question: string,
        result: TranscriptSearchResult,
        encountersById: ReadonlyMap<string, Encounter>,
    ): PassagesView {
        return this.passageFormatter.getPassagesView(question, result, encountersById);
    }

    public getPreparationNotice(preparation: PatientIndexPreparation): PreparationView | null {
        return this.noticeFormatter.getPreparationNotice(preparation);
    }

    public getPreparingNotice(): PreparationView {
        return this.noticeFormatter.getPreparingNotice();
    }

    public getScreenView(
        content: PatientSearchView,
        preparation: PreparationView | null,
    ): PatientSearchScreenView {
        return new PatientSearchScreenView(content, preparation);
    }

    public getSingleEncounterView(): NoticeView {
        return this.noticeFormatter.getSingleEncounterView();
    }
}

Container.register(
    PatientSearchPresenter,
    () =>
        new PatientSearchPresenter(
            Container.get(AskFormatter),
            Container.get(EvolutionFormatter),
            Container.get(NoticeFormatter),
            Container.get(PassageFormatter),
        ),
);
