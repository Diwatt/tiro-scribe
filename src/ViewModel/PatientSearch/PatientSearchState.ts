import type { Observable, ObservableObject } from '@legendapp/state';
import { observable } from '@legendapp/state';
import { AppLogger } from '@/Core/AppLogger';
import { AppRouter } from '@/Core/AppRouter';
import { Container } from '@/Core/Container';
import type { Encounter, EncounterPatient } from '@/Entity';
import { ErrorMessage } from '@/Exception';
import { RoutePath } from '@/Navigation';
import {
    EmbeddingIndexPreparer,
    EvolutionSearchRequest,
    type EvolutionSearchResult,
    PatientIndexPreparation,
    TranscriptSearch,
    type TranscriptSearchHit,
    TranscriptSearchRequest,
    type TranscriptSearchResult,
} from '@/Retrieval';
import type { ScreenLoad } from '../ScreenLoad/ScreenLoad';
import { ScreenLoadState } from '../ScreenLoad/ScreenLoadState';
import { ScreenLoadVerdict } from '../ScreenLoad/ScreenLoadVerdict';
import { PatientSearchLoader } from './PatientSearchLoader';
import { PatientSearchPresenter } from './PatientSearchPresenter';
import { StageState } from './Synthesis/StageState';
import { NoticeKind } from './Value/NoticeKind';
import type { PatientSearchScreenView } from './Value/PatientSearchScreenView';
import type { PatientSearchView } from './Value/PatientSearchView';
import { PatientSearchViewKind } from './Value/PatientSearchViewKind';
import type { SourceView } from './Synthesis/Value/SourceView';
import type { PreparationView } from './Value/PreparationView';
import { ResultTab } from './Value/ResultTab';

/**
 * PatientSearchState - the search screen of one subject: prepares the
 * embedding index while the field is already usable, runs one search at a time
 * where the latest wins, and keeps the query on screen only (never in the logs).
 */
export class PatientSearchState {
    public readonly isPassagesExpanded$: Observable<boolean> = observable(false);
    public readonly isSearching$: Observable<boolean> = observable(false);
    public readonly query$: Observable<string> = observable('');
    public readonly selectedTab$: Observable<ResultTab> = observable<ResultTab>(ResultTab.Passages);
    public readonly view$: ObservableObject<ScreenLoad<PatientSearchScreenView>>;

    private readonly loadState = new ScreenLoadState<PatientSearchScreenView>();
    private encounters: readonly Encounter[] = [];
    private encountersById: ReadonlyMap<string, Encounter> = new Map();
    private evolution: EvolutionSearchResult | null = null;
    private isFocused = false;
    private isIndexPrepared = false;
    private openedHitsByEncounterId: ReadonlyMap<string, readonly TranscriptSearchHit[]> = new Map();
    private passages: TranscriptSearchResult | null = null;
    private patientId: string | null = null;
    private preparation: PreparationView | null = null;
    private preparationNumber = 0;
    private preparationTask: Promise<void> | null = null;
    private searchedQuery = '';
    private searchNumber = 0;
    private searchTask: Promise<void> = Promise.resolve();
    private subject: EncounterPatient | null = null;

    public constructor(
        private readonly loader: PatientSearchLoader,
        private readonly presenter: PatientSearchPresenter,
        private readonly transcriptSearch: TranscriptSearch,
        private readonly indexPreparer: EmbeddingIndexPreparer,
        private readonly appRouter: AppRouter,
        private readonly logger: AppLogger,
        public readonly synthesis: StageState,
    ) {
        this.view$ = this.loadState.load$;
    }

    public clearSearch(): void {
        this.forgetSearch();
        const content = this.getContent();
        if (content !== null && !PatientSearchState.isModelUnavailable(content)) {
            this.publish(this.presenter.getStartView(this.encounters));
            this.synthesis.offer(this.encounters);
        }
    }

    /** Forgets the subject and its search once the screen is left for good. */
    public close(): void {
        this.isFocused = false;
        this.patientId = null;
        this.reset();
    }

    public async dispose(): Promise<void> {
        this.isFocused = false;
        this.preparationNumber += 1;
        await this.releaseModel();
    }

    public goBack(): void {
        this.appRouter.back();
    }

    /** Loads the subject, or resumes the search in place when the screen
     * regains focus on the same subject. */
    public async load(patientUuid: string): Promise<void> {
        this.isFocused = true;
        const isResuming = this.patientId === patientUuid && this.getContent() !== null;
        if (!isResuming) {
            this.patientId = patientUuid;
            this.reset();
        }
        try {
            const loaded = await this.loader.load(patientUuid);
            if (this.patientId !== patientUuid) {
                return;
            }
            this.subject = loaded.subject;
            this.encounters = loaded.encounters;
            this.encountersById = new Map(
                loaded.encounters.map((encounter) => [encounter.getUuid(), encounter] as const),
            );
        } catch (error: unknown) {
            this.publishLoadFailure(patientUuid, error);

            return;
        }
        await this.startPreparation(patientUuid);
    }

    public openEncounterAt(encounterId: string, startMs: number): void {
        this.appRouter.open(RoutePath.ENCOUNTER, { encounterUuid: encounterId, focusStartMs: startMs });
    }

    /** A source opens its passage at its time, or the summary of its encounter. */
    public openSource(source: SourceView): void {
        if (source.startMs === null) {
            this.appRouter.open(RoutePath.ENCOUNTER, { encounterUuid: source.encounterId, isSummaryOpen: true });

            return;
        }
        this.openEncounterAt(source.encounterId, source.startMs);
    }

    public openModels(): void {
        this.appRouter.open(RoutePath.MODELS);
    }

    public async retry(): Promise<void> {
        const patientId = this.patientId;
        if (patientId === null) {
            return;
        }
        if (this.getContent() === null) {
            await this.load(patientId);

            return;
        }
        if (!this.isIndexPrepared) {
            await this.startPreparation(patientId);
        }
        await this.search(this.query$.get());
    }

    public async search(query: string): Promise<void> {
        const trimmed = query.trim();
        if (trimmed === '' || this.patientId === null) {
            return;
        }
        this.query$.set(trimmed);
        this.synthesis.clear();
        this.searchNumber += 1;
        await this.runInTurn((patientId, searchNumber) => this.loadResults(patientId, trimmed, searchNumber));
    }

    public selectTab(tab: ResultTab): void {
        this.selectedTab$.set(tab);
    }

    public setQuery(value: string): void {
        if (value === '') {
            this.clearSearch();

            return;
        }
        this.query$.set(value);
    }

    /** Lists every passage of one encounter inside its chronological row. */
    public async showEncounterPassages(encounterId: string): Promise<void> {
        if (this.passages === null) {
            return;
        }
        await this.runInTurn((patientId, searchNumber) =>
            this.loadEncounterPassages(patientId, encounterId, searchNumber),
        );
    }

    public togglePassages(): void {
        this.isPassagesExpanded$.set(!this.isPassagesExpanded$.get());
    }

    private static isModelUnavailable(content: PatientSearchView): boolean {
        return content.kind === PatientSearchViewKind.Notice && content.noticeKind === NoticeKind.ModelUnavailable;
    }

    private forgetSearch(): void {
        this.synthesis.clear();
        this.searchNumber += 1;
        this.searchedQuery = '';
        this.evolution = null;
        this.openedHitsByEncounterId = new Map();
        this.passages = null;
        this.query$.set('');
        this.isPassagesExpanded$.set(false);
        this.isSearching$.set(false);
        this.selectedTab$.set(ResultTab.Passages);
    }

    private getContent(): PatientSearchView | null {
        const load = this.view$.get();

        return load.verdict === ScreenLoadVerdict.Ready ? load.view.content : null;
    }

    private async loadEncounterPassages(patientId: string, encounterId: string, searchNumber: number): Promise<void> {
        const result = await this.transcriptSearch.searchTopK(
            this.searchedQuery,
            new TranscriptSearchRequest(TranscriptSearchRequest.DEFAULT_TOP_K, patientId, [encounterId]),
        );
        if (searchNumber !== this.searchNumber || result.hits.length === 0) {
            return;
        }
        this.openedHitsByEncounterId = new Map([...this.openedHitsByEncounterId, [encounterId, result.hits]]);
        this.publishResults();
    }

    private async loadResults(patientId: string, query: string, searchNumber: number): Promise<void> {
        const passages = await this.transcriptSearch.searchTopK(
            query,
            new TranscriptSearchRequest(TranscriptSearchRequest.DEFAULT_TOP_K, patientId),
        );
        const hasEvolution = passages.hits.length > 0 && this.encounters.length > 1;
        const evolution = hasEvolution
            ? await this.transcriptSearch.searchEvolution(query, new EvolutionSearchRequest(patientId))
            : null;
        if (searchNumber !== this.searchNumber) {
            return;
        }
        this.searchedQuery = query;
        this.passages = passages;
        this.evolution = evolution === null ? null : evolution.withHits(passages.hits);
        this.openedHitsByEncounterId = new Map();
        this.isPassagesExpanded$.set(false);
        this.selectedTab$.set(ResultTab.Passages);
        if (evolution !== null) {
            this.preparation = this.presenter.getPreparationNotice(
                new PatientIndexPreparation(true, evolution.indexedEncounterCount, evolution.totalEncounterCount),
            );
        }
        this.publishResults();
        this.synthesis.offer(this.encounters, query, passages.hits);
        this.logger.debug('[PatientSearchState] results loaded', {
            patientUuid: patientId,
            nbHits: passages.hits.length,
            nbEncounters: new Set(passages.hits.map((hit) => hit.encounterId)).size,
        });
    }

    /** Downloads, loads and reserves the embedding model, then catches up the
     * missing chunks; the first search waits for this task. */
    private async prepareIndex(patientUuid: string): Promise<void> {
        this.preparationNumber += 1;
        const preparationNumber = this.preparationNumber;
        this.isIndexPrepared = false;
        try {
            const preparation = await this.indexPreparer.prepare(patientUuid);
            if (!this.isFocused) {
                await this.releaseModel();

                return;
            }
            const content = this.getContent();
            if (preparationNumber !== this.preparationNumber || content === null) {
                return;
            }
            this.preparation = this.presenter.getPreparationNotice(preparation);
            if (!preparation.isModelAvailable) {
                this.publish(this.presenter.getModelUnavailableView());
                this.logger.warn('[PatientSearchState] embedding model unavailable', { patientUuid });

                return;
            }
            this.isIndexPrepared = true;
            this.publish(content);
            this.logger.debug('[PatientSearchState] loaded', {
                patientUuid,
                nbEncounters: this.encounters.length,
                nbIndexedEncounters: preparation.nbIndexedEncounters,
            });
        } catch (error: unknown) {
            if (preparationNumber !== this.preparationNumber) {
                return;
            }
            this.preparation = null;
            this.publishFailure('[PatientSearchState] preparation failed', patientUuid, error);
        }
    }

    private publish(content: PatientSearchView): void {
        this.loadState.showReady(this.presenter.getScreenView(this.subject, content, this.preparation));
    }

    private publishFailure(label: string, patientUuid: string, error: unknown): void {
        this.logger.error(label, { patientUuid, message: ErrorMessage.describe(error) });
        this.publish(this.presenter.getFailureView());
    }

    private publishLoadFailure(patientUuid: string, error: unknown): void {
        this.logger.error('[PatientSearchState] load failed', {
            patientUuid,
            message: ErrorMessage.describe(error),
        });
        if (this.patientId === patientUuid) {
            this.loadState.showFailed(this.presenter.getFailureMessage());
        }
    }

    private publishResults(): void {
        if (this.passages === null || this.passages.hits.length === 0) {
            this.publish(this.presenter.getEmptyView());

            return;
        }
        this.publish(
            this.presenter.getResultsView(
                this.passages,
                this.evolution,
                this.encountersById,
                this.openedHitsByEncounterId,
            ),
        );
    }

    /** A search on an index that never got ready reads as a failure, unless the missing model already says why. */
    private publishUnprepared(): void {
        const content = this.getContent();
        if (content !== null && !PatientSearchState.isModelUnavailable(content)) {
            this.publish(this.presenter.getFailureView());
        }
    }

    private async releaseModel(): Promise<void> {
        try {
            await this.indexPreparer.releaseModel();
        } catch (error: unknown) {
            this.logger.warn('[PatientSearchState] release model failed', {
                message: ErrorMessage.describe(error),
            });
        }
    }

    private reset(): void {
        this.preparationNumber += 1;
        this.isIndexPrepared = false;
        this.preparationTask = null;
        this.encounters = [];
        this.encountersById = new Map();
        this.preparation = null;
        this.subject = null;
        this.forgetSearch();
        this.loadState.showLoading();
    }

    /** Runs one search after the previous one, the native embedder refusing
     * overlapping calls; a search overtaken meanwhile is dropped. */
    private async runInTurn(run: (patientId: string, searchNumber: number) => Promise<void>): Promise<void> {
        const searchNumber = this.searchNumber;
        const previousTask = this.searchTask;
        this.isSearching$.set(true);
        this.searchTask = (async () => {
            await previousTask;
            await this.runSearch(searchNumber, run);
        })();
        await this.searchTask;
    }

    private async runSearch(
        searchNumber: number,
        run: (patientId: string, searchNumber: number) => Promise<void>,
    ): Promise<void> {
        const patientId = this.patientId;
        if (searchNumber !== this.searchNumber || patientId === null) {
            return;
        }
        try {
            await this.preparationTask;
            if (searchNumber !== this.searchNumber) {
                return;
            }
            if (!this.isIndexPrepared) {
                this.publishUnprepared();

                return;
            }
            await run(patientId, searchNumber);
        } catch (error: unknown) {
            if (searchNumber === this.searchNumber) {
                this.publishFailure('[PatientSearchState] search failed', patientId, error);
            }
        } finally {
            if (searchNumber === this.searchNumber) {
                this.isSearching$.set(false);
            }
        }
    }

    /** Results stay in place while the model reloads; any other content goes
     * back to the start with the preparation line. */
    private async startPreparation(patientUuid: string): Promise<void> {
        if (this.getContent()?.kind !== PatientSearchViewKind.Results) {
            this.preparation = this.presenter.getPreparingNotice();
            this.publish(this.presenter.getStartView(this.encounters));
            this.synthesis.offer(this.encounters);
        }
        this.preparationTask = this.prepareIndex(patientUuid);
        await this.preparationTask;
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
            Container.get(StageState),
        ),
);
