import type { Observable, ObservableObject } from '@legendapp/state';
import { observable } from '@legendapp/state';
import { AppLogger } from '@/Core/AppLogger';
import { AppRouter } from '@/Core/AppRouter';
import { Container } from '@/Core/Container';
import type { Encounter } from '@/Entity';
import { ErrorMessage } from '@/Exception';
import { RoutePath } from '@/Navigation';
import {
    EmbeddingIndexPreparer,
    EvolutionSearchRequest,
    PatientIndexPreparation,
    TranscriptSearch,
    TranscriptSearchRequest,
    type TranscriptSearchResult,
} from '@/Retrieval';
import type { ScreenLoad } from '../ScreenLoad/ScreenLoad';
import { ScreenLoadState } from '../ScreenLoad/ScreenLoadState';
import { ScreenLoadVerdict } from '../ScreenLoad/ScreenLoadVerdict';
import { PatientSearchLoader } from './PatientSearchLoader';
import { PatientSearchPresenter } from './PatientSearchPresenter';
import type { AskView } from './Value/AskView';
import { NoticeKind } from './Value/NoticeKind';
import type { PassagesView } from './Value/PassagesView';
import type { PatientSearchScreenView } from './Value/PatientSearchScreenView';
import type { PatientSearchView } from './Value/PatientSearchView';
import { PatientSearchViewKind } from './Value/PatientSearchViewKind';
import type { PreparationView } from './Value/PreparationView';

/**
 * PatientSearchState - the "ask about their sessions" screen of one subject:
 * prepares the embedding index in the background while the question field is
 * usable, runs the top-k and evolution searches, and keeps the question on
 * screen only (never in the logs).
 */
export class PatientSearchState {
    public readonly isPassagesExpanded$: Observable<boolean> = observable(false);
    public readonly isSearching$: Observable<boolean> = observable(false);
    public readonly question$: Observable<string> = observable('');
    public readonly view$: ObservableObject<ScreenLoad<PatientSearchScreenView>>;

    private readonly loadState = new ScreenLoadState<PatientSearchScreenView>();
    private askView: AskView | null = null;
    private encounters: readonly Encounter[] = [];
    private encountersById: ReadonlyMap<string, Encounter> = new Map();
    private isIndexPrepared = false;
    private passagesView: PassagesView | null = null;
    private patientId: string | null = null;
    private preparation: PreparationView | null = null;
    private preparationTask: Promise<void> | null = null;

    public constructor(
        private readonly loader: PatientSearchLoader,
        private readonly presenter: PatientSearchPresenter,
        private readonly transcriptSearch: TranscriptSearch,
        private readonly indexPreparer: EmbeddingIndexPreparer,
        private readonly appRouter: AppRouter,
        private readonly logger: AppLogger,
    ) {
        this.view$ = this.loadState.load$;
    }

    public async ask(query: string): Promise<void> {
        const trimmed = query.trim();
        if (trimmed === '' || this.isSearching$.get()) {
            return;
        }
        this.question$.set(trimmed);
        await this.searchPassages(trimmed, null);
    }

    public backToAsk(): void {
        if (this.askView === null) {
            return;
        }
        this.publish(this.askView);
    }

    public async dispose(): Promise<void> {
        try {
            await this.indexPreparer.releaseModel();
        } catch (error: unknown) {
            this.logger.warn('[PatientSearchState] release model failed', {
                message: ErrorMessage.describe(error),
            });
        }
    }

    public goBack(): void {
        const content = this.getContent();
        if (content === null) {
            this.appRouter.back();

            return;
        }
        switch (content.kind) {
            case PatientSearchViewKind.Ask:
                this.appRouter.back();

                return;
            case PatientSearchViewKind.Passages:
                this.backToAsk();

                return;
            case PatientSearchViewKind.Evolution:
                this.showPassages();

                return;
            case PatientSearchViewKind.Notice:
                this.backFromNotice(content.noticeKind);

                return;
        }
    }

    public async load(patientUuid: string): Promise<void> {
        this.reset(patientUuid);
        try {
            const encounters = await this.loader.load(patientUuid);
            this.encounters = encounters;
            this.encountersById = new Map(encounters.map((encounter) => [encounter.getUuid(), encounter] as const));
            this.askView = this.presenter.getAskView(encounters);
            this.preparation = this.presenter.getPreparingNotice();
            this.publish(this.askView);
            this.preparationTask = this.prepareIndex(patientUuid);
            await this.preparationTask;
        } catch (error: unknown) {
            this.publishLoadFailure('[PatientSearchState] load failed', patientUuid, error);
        }
    }

    public openEncounterAt(encounterId: string, startMs: number): void {
        this.appRouter.open(RoutePath.ENCOUNTER, { encounterUuid: encounterId, focusStartMs: startMs });
    }

    public async openEvolution(): Promise<void> {
        const question = this.question$.get().trim();
        const patientId = this.patientId;
        if (question === '' || patientId === null) {
            return;
        }
        if (this.encounters.length < 2) {
            this.publish(this.presenter.getSingleEncounterView());

            return;
        }
        try {
            const result = await this.transcriptSearch.searchEvolution(question, new EvolutionSearchRequest(patientId));
            this.preparation = this.presenter.getPreparationNotice(
                new PatientIndexPreparation(true, result.indexedEncounterCount, result.totalEncounterCount),
            );
            this.publish(this.presenter.getEvolutionView(question, result, this.encountersById));
            this.logger.debug('[PatientSearchState] evolution loaded', {
                patientUuid: patientId,
                nbEncounters: result.totalEncounterCount,
                nbIndexedEncounters: result.indexedEncounterCount,
            });
        } catch (error: unknown) {
            this.publishFailure('[PatientSearchState] evolution failed', patientId, error);
        }
    }

    public async retry(): Promise<void> {
        const patientId = this.patientId;
        if (patientId === null) {
            return;
        }
        await this.load(patientId);
    }

    public setQuestion(value: string): void {
        this.question$.set(value);
    }

    public async showEncounterPassages(encounterId: string): Promise<void> {
        const question = this.question$.get().trim();
        if (question === '') {
            return;
        }
        await this.searchPassages(question, [encounterId]);
    }

    public showPassages(): void {
        if (this.passagesView === null) {
            this.backToAsk();

            return;
        }
        this.publish(this.passagesView);
    }

    public togglePassages(): void {
        this.isPassagesExpanded$.set(!this.isPassagesExpanded$.get());
    }

    private backFromNotice(noticeKind: NoticeKind): void {
        if (noticeKind === NoticeKind.Empty) {
            this.backToAsk();

            return;
        }
        if (noticeKind === NoticeKind.SingleEncounter) {
            this.showPassages();

            return;
        }
        this.appRouter.back();
    }

    private getContent(): PatientSearchView | null {
        const load = this.view$.get();

        return load.verdict === ScreenLoadVerdict.Ready ? load.view.content : null;
    }

    /** Downloads, loads and reserves the embedding model, then catches up the
     * missing chunks: the ask screen is already interactive meanwhile, and the
     * first search waits for this task. */
    private async prepareIndex(patientUuid: string): Promise<void> {
        try {
            const preparation = await this.indexPreparer.prepare(patientUuid);
            if (this.patientId !== patientUuid || this.askView === null) {
                return;
            }
            if (!preparation.isModelAvailable) {
                this.preparation = null;
                this.publish(this.presenter.getModelUnavailableView());
                this.logger.warn('[PatientSearchState] embedding model unavailable', { patientUuid });

                return;
            }
            this.preparation = this.presenter.getPreparationNotice(preparation);
            this.isIndexPrepared = true;
            this.publish(this.askView);
            this.logger.debug('[PatientSearchState] loaded', {
                patientUuid,
                nbEncounters: this.encounters.length,
                nbIndexedEncounters: preparation.nbIndexedEncounters,
            });
        } catch (error: unknown) {
            this.publishLoadFailure('[PatientSearchState] load failed', patientUuid, error);
        }
    }

    private publish(content: PatientSearchView): void {
        this.isPassagesExpanded$.set(false);
        this.loadState.showReady(this.presenter.getScreenView(content, this.preparation));
    }

    private publishFailure(label: string, patientUuid: string, error: unknown): void {
        this.logger.error(label, { patientUuid, message: ErrorMessage.describe(error) });
        this.publish(this.presenter.getFailureView());
    }

    private publishLoadFailure(label: string, patientUuid: string, error: unknown): void {
        this.logger.error(label, { patientUuid, message: ErrorMessage.describe(error) });
        this.loadState.showFailed(this.presenter.getFailureMessage());
    }

    private publishPassages(patientId: string, question: string, result: TranscriptSearchResult): void {
        if (result.hits.length === 0) {
            this.passagesView = null;
            this.publish(this.presenter.getEmptyView(this.encounters.length));

            return;
        }
        const view = this.presenter.getPassagesView(question, result, this.encountersById);
        this.passagesView = view;
        this.publish(view);
        this.logger.debug('[PatientSearchState] passages loaded', {
            patientUuid: patientId,
            nbHits: result.hits.length,
            nbEncounters: new Set(result.hits.map((hit) => hit.encounterId)).size,
        });
    }

    private reset(patientUuid: string): void {
        this.patientId = patientUuid;
        this.question$.set('');
        this.isPassagesExpanded$.set(false);
        this.isSearching$.set(false);
        this.isIndexPrepared = false;
        this.preparationTask = null;
        this.askView = null;
        this.encounters = [];
        this.encountersById = new Map();
        this.passagesView = null;
        this.preparation = null;
        this.loadState.showLoading();
    }

    private async searchPassages(question: string, encounterIds: readonly string[] | null): Promise<void> {
        const patientId = this.patientId;
        if (patientId === null || this.isSearching$.get()) {
            return;
        }
        this.isSearching$.set(true);
        try {
            await this.preparationTask;
            if (!this.isIndexPrepared) {
                return;
            }
            const result = await this.transcriptSearch.searchTopK(
                question,
                new TranscriptSearchRequest(TranscriptSearchRequest.DEFAULT_TOP_K, patientId, encounterIds),
            );
            this.publishPassages(patientId, question, result);
        } catch (error: unknown) {
            this.publishFailure('[PatientSearchState] search failed', patientId, error);
        } finally {
            this.isSearching$.set(false);
        }
    }
}

Container.register(
    PatientSearchState,
    () =>
        new PatientSearchState(
            Container.get(PatientSearchLoader),
            Container.get(PatientSearchPresenter),
            Container.get(TranscriptSearch),
            Container.get(EmbeddingIndexPreparer),
            Container.get(AppRouter),
            Container.get(AppLogger),
        ),
);
