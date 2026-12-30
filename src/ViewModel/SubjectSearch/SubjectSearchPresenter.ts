import { Container } from '@/Core/Container';
import type { Encounter } from '@/Entity';
import type { EvolutionSearchResult, SubjectIndexPreparation, TranscriptSearchResult } from '@/Retrieval';
import { SubjectAskFormatter } from './SubjectAskFormatter';
import { SubjectEvolutionFormatter } from './SubjectEvolutionFormatter';
import { SubjectNoticeFormatter } from './SubjectNoticeFormatter';
import { SubjectPassageFormatter } from './SubjectPassageFormatter';
import type { SubjectAskView } from './Value/SubjectAskView';
import type { SubjectEvolutionView } from './Value/SubjectEvolutionView';
import type { SubjectNoticeView } from './Value/SubjectNoticeView';
import type { SubjectPassagesView } from './Value/SubjectPassagesView';
import type { SubjectPreparationView } from './Value/SubjectPreparationView';
import { SubjectSearchScreenView } from './Value/SubjectSearchScreenView';
import type { SubjectSearchView } from './Value/SubjectSearchView';

/**
 * SubjectSearchPresenter - the wording of the subject search screen: turns the
 * loaded encounters and search results into the views and notices the screen
 * shows. Pure wording: no I/O, no live state.
 */
export class SubjectSearchPresenter {
    public constructor(
        private readonly askFormatter: SubjectAskFormatter,
        private readonly evolutionFormatter: SubjectEvolutionFormatter,
        private readonly noticeFormatter: SubjectNoticeFormatter,
        private readonly passageFormatter: SubjectPassageFormatter,
    ) {}

    public getAskView(encounters: readonly Encounter[]): SubjectAskView {
        return this.askFormatter.getAskView(encounters);
    }

    public getEmptyView(nbEncounters: number): SubjectNoticeView {
        return this.noticeFormatter.getEmptyView(nbEncounters);
    }

    public getEvolutionView(
        question: string,
        result: EvolutionSearchResult,
        encountersById: ReadonlyMap<string, Encounter>,
    ): SubjectEvolutionView {
        return this.evolutionFormatter.getEvolutionView(question, result, encountersById);
    }

    public getFailureMessage(): string {
        return this.noticeFormatter.getFailureTitle();
    }

    public getFailureView(): SubjectNoticeView {
        return this.noticeFormatter.getFailureView();
    }

    public getModelUnavailableView(): SubjectNoticeView {
        return this.noticeFormatter.getModelUnavailableView();
    }

    public getPassagesView(
        question: string,
        result: TranscriptSearchResult,
        encountersById: ReadonlyMap<string, Encounter>,
    ): SubjectPassagesView {
        return this.passageFormatter.getPassagesView(question, result, encountersById);
    }

    public getPreparationNotice(preparation: SubjectIndexPreparation): SubjectPreparationView | null {
        return this.noticeFormatter.getPreparationNotice(preparation);
    }

    public getPreparingView(): SubjectNoticeView {
        return this.noticeFormatter.getPreparingView();
    }

    public getScreenView(
        content: SubjectSearchView,
        preparation: SubjectPreparationView | null,
    ): SubjectSearchScreenView {
        return new SubjectSearchScreenView(content, preparation);
    }

    public getSingleEncounterView(): SubjectNoticeView {
        return this.noticeFormatter.getSingleEncounterView();
    }
}

Container.register(
    SubjectSearchPresenter,
    () =>
        new SubjectSearchPresenter(
            Container.get(SubjectAskFormatter),
            Container.get(SubjectEvolutionFormatter),
            Container.get(SubjectNoticeFormatter),
            Container.get(SubjectPassageFormatter),
        ),
);
