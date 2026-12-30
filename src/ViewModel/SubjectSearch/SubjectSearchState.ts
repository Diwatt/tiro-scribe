import type { Observable, ObservableObject } from '@legendapp/state';
import { observable } from '@legendapp/state';
import { AppLogger } from '@/Core/AppLogger';
import { AppRouter } from '@/Core/AppRouter';
import { Container } from '@/Core/Container';
import type { Encounter } from '@/Entity';
import { ErrorMessage } from '@/Exception';
import { Routes } from '@/Navigation';
import {
    EmbeddingIndexPreparer,
    EvolutionSearchOptions,
    SubjectIndexPreparation,
    TranscriptSearch,
    TranscriptSearchOptions,
    type TranscriptSearchResult,
} from '@/Retrieval';
import type { ScreenLoad } from '../ScreenLoad/ScreenLoad';
import { ScreenLoadState } from '../ScreenLoad/ScreenLoadState';
import { ScreenLoadVerdict } from '../ScreenLoad/ScreenLoadVerdict';
import { SubjectSearchLoader } from './SubjectSearchLoader';
import { SubjectSearchPresenter } from './SubjectSearchPresenter';
import type { SubjectAskView } from './Value/SubjectAskView';
import { SubjectNoticeKind } from './Value/SubjectNoticeKind';
import type { SubjectPassagesView } from './Value/SubjectPassagesView';
import type { SubjectPreparationView } from './Value/SubjectPreparationView';
import type { SubjectSearchScreenView } from './Value/SubjectSearchScreenView';
import type { SubjectSearchView } from './Value/SubjectSearchView';
import { SubjectSearchViewKind } from './Value/SubjectSearchViewKind';

/**
 * SubjectSearchState - the "ask about their sessions" screen of one subject:
 * prepares the embedding model and catches up indexing on demand, runs the
 * top-k passage search and the chronological evolution search, and keeps the
 * question on screen only (never in the logs).
 */
export class SubjectSearchState {
    public readonly isPassagesExpanded$: Observable<boolean> = observable(false);
    public readonly question$: Observable<string> = observable('');
    public readonly view$: ObservableObject<ScreenLoad<SubjectSearchScreenView>>;

    private readonly loadState = new ScreenLoadState<SubjectSearchScreenView>();
    private askView: SubjectAskView | null = null;
    private encounters: readonly Encounter[] = [];
    private encountersById: ReadonlyMap<string, Encounter> = new Map();
    private passagesView: SubjectPassagesView | null = null;
    private patientId: string | null = null;
    private preparation: SubjectPreparationView | null = null;

    public constructor(
        private readonly loader: SubjectSearchLoader,
        private readonly presenter: SubjectSearchPresenter,
        private readonly transcriptSearch: TranscriptSearch,
        private readonly indexPreparer: EmbeddingIndexPreparer,
        private readonly appRouter: AppRouter,
        private readonly logger: AppLogger,
    ) {
        this.view$ = this.loadState.load$;
    }

    public async ask(query: string): Promise<void> {
        const trimmed = query.trim();
        if (trimmed === '') {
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
            this.logger.warn('[SubjectSearchState] release model failed', {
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
            case SubjectSearchViewKind.Ask:
                this.appRouter.back();

                return;
            case SubjectSearchViewKind.Passages:
                this.backToAsk();

                return;
            case SubjectSearchViewKind.Evolution:
                this.showPassages();

                return;
            case SubjectSearchViewKind.Notice:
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
            this.publish(this.presenter.getPreparingView());
            const preparation = await this.indexPreparer.prepare(patientUuid);
            if (!preparation.isModelAvailable) {
                this.publish(this.presenter.getModelUnavailableView());
                this.logger.warn('[SubjectSearchState] embedding model unavailable', { patientUuid });

                return;
            }
            this.preparation = this.presenter.getPreparationNotice(preparation);
            this.publish(this.askView);
            this.logger.debug('[SubjectSearchState] loaded', {
                patientUuid,
                nbEncounters: encounters.length,
                nbIndexedEncounters: preparation.nbIndexedEncounters,
            });
        } catch (error: unknown) {
            this.publishLoadFailure('[SubjectSearchState] load failed', patientUuid, error);
        }
    }

    public openEncounterAt(encounterId: string, startMs: number): void {
        this.appRouter.open(Routes.ENCOUNTER, { encounterUuid: encounterId, focusStartMs: startMs });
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
            const result = await this.transcriptSearch.searchEvolution(question, new EvolutionSearchOptions(patientId));
            this.preparation = this.presenter.getPreparationNotice(
                new SubjectIndexPreparation(true, result.indexedEncounterCount, result.totalEncounterCount),
            );
            this.publish(this.presenter.getEvolutionView(question, result, this.encountersById));
            this.logger.debug('[SubjectSearchState] evolution loaded', {
                patientUuid: patientId,
                nbEncounters: result.totalEncounterCount,
                nbIndexedEncounters: result.indexedEncounterCount,
            });
        } catch (error: unknown) {
            this.publishFailure('[SubjectSearchState] evolution failed', patientId, error);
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

    private backFromNotice(noticeKind: SubjectNoticeKind): void {
        if (noticeKind === SubjectNoticeKind.Empty) {
            this.backToAsk();

            return;
        }
        if (noticeKind === SubjectNoticeKind.SingleEncounter) {
            this.showPassages();

            return;
        }
        this.appRouter.back();
    }

    private getContent(): SubjectSearchView | null {
        const load = this.view$.get();

        return load.verdict === ScreenLoadVerdict.Ready ? load.view.content : null;
    }

    private publish(content: SubjectSearchView): void {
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
        this.logger.debug('[SubjectSearchState] passages loaded', {
            patientUuid: patientId,
            nbHits: result.hits.length,
            nbEncounters: new Set(result.hits.map((hit) => hit.encounterId)).size,
        });
    }

    private reset(patientUuid: string): void {
        this.patientId = patientUuid;
        this.question$.set('');
        this.isPassagesExpanded$.set(false);
        this.askView = null;
        this.encounters = [];
        this.encountersById = new Map();
        this.passagesView = null;
        this.preparation = null;
        this.loadState.showLoading();
    }

    private async searchPassages(question: string, encounterIds: readonly string[] | null): Promise<void> {
        const patientId = this.patientId;
        if (patientId === null) {
            return;
        }
        try {
            const result = await this.transcriptSearch.searchTopK(
                question,
                new TranscriptSearchOptions(TranscriptSearchOptions.DEFAULT_TOP_K, patientId, encounterIds),
            );
            this.publishPassages(patientId, question, result);
        } catch (error: unknown) {
            this.publishFailure('[SubjectSearchState] search failed', patientId, error);
        }
    }
}

Container.register(
    SubjectSearchState,
    () =>
        new SubjectSearchState(
            Container.get(SubjectSearchLoader),
            Container.get(SubjectSearchPresenter),
            Container.get(TranscriptSearch),
            Container.get(EmbeddingIndexPreparer),
            Container.get(AppRouter),
            Container.get(AppLogger),
        ),
);
