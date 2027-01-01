import { Container } from '@/Core/Container';
import type { Encounter, EncounterPatient } from '@/Entity';
import { Localization } from '@/Localization';
import type {
    EvolutionSearchResult,
    PatientIndexPreparation,
    TranscriptSearchResult,
} from '@/Retrieval';
import { PatientFormatter } from '../Wording/PatientFormatter';
import { EvolutionFormatter } from './EvolutionFormatter';
import { NoticeFormatter } from './NoticeFormatter';
import { PassageFormatter } from './PassageFormatter';
import { StartFormatter } from './StartFormatter';
import type { NoticeView } from './Value/NoticeView';
import { PatientSearchScreenView } from './Value/PatientSearchScreenView';
import type { PatientSearchView } from './Value/PatientSearchView';
import type { PreparationView } from './Value/PreparationView';
import { ResultsView } from './Value/ResultsView';
import type { StartView } from './Value/StartView';

/**
 * PatientSearchPresenter - the wording of the subject search screen: turns the
 * loaded encounters and search results into the views and notices the screen
 * shows. Pure wording: no I/O, no live state.
 */
export class PatientSearchPresenter {
    public constructor(
        private readonly localization: Localization,
        private readonly startFormatter: StartFormatter,
        private readonly evolutionFormatter: EvolutionFormatter,
        private readonly noticeFormatter: NoticeFormatter,
        private readonly passageFormatter: PassageFormatter,
        private readonly patientFormatter: PatientFormatter,
    ) {}

    public getEmptyView(): NoticeView {
        return this.noticeFormatter.getEmptyView();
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

    public getPreparationNotice(preparation: PatientIndexPreparation): PreparationView | null {
        return this.noticeFormatter.getPreparationNotice(preparation);
    }

    public getPreparingNotice(): PreparationView {
        return this.noticeFormatter.getPreparingNotice();
    }

    public getResultsView(
        passages: TranscriptSearchResult,
        evolution: EvolutionSearchResult | null,
        encountersById: ReadonlyMap<string, Encounter>,
        expandedEncounterIds: ReadonlySet<string>,
        query = '',
    ): ResultsView {
        return new ResultsView(
            this.passageFormatter.getPassagesView(passages, encountersById, query),
            evolution === null
                ? null
                : this.evolutionFormatter.getEvolutionView(evolution, encountersById, expandedEncounterIds, query),
        );
    }

    public getScreenView(
        subject: EncounterPatient | null,
        content: PatientSearchView,
        preparation: PreparationView | null,
    ): PatientSearchScreenView {
        return new PatientSearchScreenView(
            this.patientFormatter.getSubjectName(subject),
            this.localization.getLL().subjectSearch.placeholder(),
            content,
            preparation,
        );
    }

    public getStartView(encounters: readonly Encounter[]): StartView {
        return this.startFormatter.getStartView(encounters);
    }
}

Container.register(
    PatientSearchPresenter,
    () =>
        new PatientSearchPresenter(
            Container.get(Localization),
            Container.get(StartFormatter),
            Container.get(EvolutionFormatter),
            Container.get(NoticeFormatter),
            Container.get(PassageFormatter),
            Container.get(PatientFormatter),
        ),
);
