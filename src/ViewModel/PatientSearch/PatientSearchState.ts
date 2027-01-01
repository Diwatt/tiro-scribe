import type { Observable, ObservableObject } from '@legendapp/state';
import { observable } from '@legendapp/state';
import { AppLogger } from '@/Core/AppLogger';
import { AppRouter } from '@/Core/AppRouter';
import { Container } from '@/Core/Container';
import type { Encounter, EncounterPatient } from '@/Entity';
import { ErrorMessage } from '@/Exception';
import { RoutePath } from '@/Navigation';
import {
    type CompletedSearch,
    PatientIndexPreparation,
    PatientSearchRequest,
    type SearchResult,
    TranscriptSearch,
} from '@/Retrieval';
import type { ScreenLoad } from '../ScreenLoad/ScreenLoad';
import { ScreenLoadState } from '../ScreenLoad/ScreenLoadState';
import { ScreenLoadVerdict } from '../ScreenLoad/ScreenLoadVerdict';
import { PatientSearchLoader } from './PatientSearchLoader';
import { PatientSearchPresenter } from './PatientSearchPresenter';
import { SearchPreparation } from './SearchPreparation';
import { SearchQueue } from './SearchQueue';
import { SynthesisState } from './Synthesis/SynthesisState';
import type { SourceView } from './Synthesis/Value/SourceView';
import { NoticeKind } from './Value/NoticeKind';
import type { PatientSearchScreenView } from './Value/PatientSearchScreenView';
import type { PatientSearchView } from './Value/PatientSearchView';
import { PatientSearchViewKind } from './Value/PatientSearchViewKind';
import type { PreparationView } from './Value/PreparationView';
import { ResultTab } from './Value/ResultTab';
import { SearchCollection } from './Value/SearchCollection';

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
    private expandedEncounterIds: ReadonlySet<string> = new Set();
    private isFocused = false;
    private patientId: string | null = null;
    private preparation: PreparationView | null = null;
    private result: CompletedSearch | null = null;
    private searchedQuery = '';
    private synthesisTask: Promise<void> = Promise.resolve();
    private patient: EncounterPatient | null = null;

    public constructor(
        private readonly loader: PatientSearchLoader,
        private readonly presenter: PatientSearchPresenter,
        private readonly searchRun: SearchCollection,
        private readonly appRouter: AppRouter,
        private readonly logger: AppLogger,
        public readonly synthesis: SynthesisState,
    ) {
        this.view$ = this.loadState.load$;
    }

    public clearSearch(): void {
        this.forgetSearch();
        const content = this.getContent();
        if (content !== null && !PatientSearchState.isModelUnavailable(content)) {
            this.publish(this.presenter.getStartView(this.encounters));
            void this.synthesis.offer(this.encounters);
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
        this.searchRun.preparation.cancel();
        this.synthesis.stopWriting();
        await this.awaitSynthesisRelease();
        await this.releaseModel();
    }

    public goBack(): void {
        this.appRouter.back();
    }

    /** The synthesis gesture of the screen: the embedding model gives its RAM back first. */
    public async launchSynthesis(): Promise<void> {
        await this.queueSynthesis(() => this.writeAnswer());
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
            this.patient = loaded.patient;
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
        if (!this.searchRun.preparation.isReady()) {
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
        this.isSearching$.set(true);
        await this.searchRun.queue.run((attemptNumber) => this.runSearch(attemptNumber, trimmed));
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

    /** Shows every relevant passage of one encounter inside its chronological row. */
    public showEncounterPassages(encounterId: string): void {
        if (this.result === null || this.expandedEncounterIds.has(encounterId)) {
            return;
        }
        this.expandedEncounterIds = new Set([...this.expandedEncounterIds, encounterId]);
        this.publishResults();
    }

    public togglePassages(): void {
        this.isPassagesExpanded$.set(!this.isPassagesExpanded$.get());
    }

    private static isModelUnavailable(content: PatientSearchView): boolean {
        return content.kind === PatientSearchViewKind.Notice && content.noticeKind === NoticeKind.ModelUnavailable;
    }

    private forgetSearch(): void {
        this.synthesis.clear();
        this.searchRun.queue.cancel();
        this.searchedQuery = '';
        this.expandedEncounterIds = new Set();
        this.result = null;
        this.query$.set('');
        this.isPassagesExpanded$.set(false);
        this.isSearching$.set(false);
        this.selectedTab$.set(ResultTab.Passages);
    }

    private getContent(): PatientSearchView | null {
        const load = this.view$.get();

        return load.verdict === ScreenLoadVerdict.Ready ? load.view.content : null;
    }

    private async loadResults(patientId: string, query: string, attemptNumber: number): Promise<void> {
        const result = await this.searchRun.transcriptSearch.searchPatient(query, new PatientSearchRequest(patientId));
        if (!this.searchRun.queue.isCurrent(attemptNumber)) {
            return;
        }
        this.searchedQuery = query;
        this.result = result;
        this.expandedEncounterIds = new Set();
        this.isPassagesExpanded$.set(false);
        this.selectedTab$.set(ResultTab.Passages);
        if (this.encounters.length > 1 && result.passages.results.length > 0) {
            this.preparation = this.presenter.getPreparationNotice(
                new PatientIndexPreparation(
                    true,
                    result.evolution.indexedEncounterCount,
                    result.evolution.totalEncounterCount,
                ),
            );
        }
        this.publishResults();
        this.handOverToSynthesis(query, result.passages.results);
        this.logger.debug('[PatientSearchState] results loaded', {
            patientUuid: patientId,
            nbResults: result.passages.results.length,
            nbEncounters: new Set(result.passages.results.map((hit) => hit.provenance.encounterId)).size,
        });
    }

    /** Downloads, loads and reserves the embedding model, then catches up the
     * missing chunks; the first search waits for this attempt. */
    private async prepareIndex(patientUuid: string): Promise<void> {
        try {
            await this.awaitSynthesisRelease();
            const preparation = await this.searchRun.preparation.prepare(patientUuid);
            if (!this.isFocused) {
                await this.releaseModel();

                return;
            }
            const content = this.getContent();
            if (preparation === null || content === null) {
                return;
            }
            this.preparation = this.presenter.getPreparationNotice(preparation);
            if (!preparation.isModelAvailable) {
                this.publish(this.presenter.getModelUnavailableView());
                this.logger.warn('[PatientSearchState] embedding model unavailable', { patientUuid });

                return;
            }
            this.publish(content);
            this.logger.debug('[PatientSearchState] loaded', {
                patientUuid,
                nbEncounters: this.encounters.length,
                nbIndexedEncounters: preparation.nbIndexedEncounters,
            });
        } catch (error: unknown) {
            this.preparation = null;
            this.publishFailure('[PatientSearchState] preparation failed', patientUuid, error);
        }
    }

    private publish(content: PatientSearchView): void {
        this.loadState.showReady(this.presenter.getScreenView(this.patient, content, this.preparation));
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
        const result = this.result;
        if (result === null || result.passages.results.length === 0) {
            this.publish(this.presenter.getEmptyView());

            return;
        }
        this.publish(
            this.presenter.getCompletedSearchView(
                result.passages,
                this.encounters.length > 1 ? result.evolution : null,
                this.encountersById,
                this.expandedEncounterIds,
                this.searchedQuery,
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
            await this.searchRun.preparation.releaseModel();
        } catch (error: unknown) {
            this.logger.warn('[PatientSearchState] release model failed', {
                message: ErrorMessage.describe(error),
            });
        }
    }

    private reset(): void {
        this.searchRun.preparation.cancel();
        this.encounters = [];
        this.encountersById = new Map();
        this.preparation = null;
        this.patient = null;
        this.forgetSearch();
        this.loadState.showLoading();
    }

    /** Runs one search after the previous one, waiting for the prepared index;
     * an overtaken search is dropped and its failure stays silent. */
    private async runSearch(attemptNumber: number, query: string): Promise<void> {
        const patientId = this.patientId;
        if (patientId === null) {
            return;
        }
        try {
            await this.awaitSynthesisRelease();
            if (!this.searchRun.queue.isCurrent(attemptNumber)) {
                return;
            }
            if (this.searchRun.preparation.hasReleasedModel()) {
                await this.reloadIndex(patientId);
            }
            await this.searchRun.preparation.awaitReady();
            if (!this.searchRun.queue.isCurrent(attemptNumber)) {
                return;
            }
            if (!this.searchRun.preparation.isReady()) {
                this.publishUnprepared();

                return;
            }
            await this.loadResults(patientId, query, attemptNumber);
        } catch (error: unknown) {
            if (this.searchRun.queue.isCurrent(attemptNumber)) {
                this.publishFailure('[PatientSearchState] search failed', patientId, error);
            }
        } finally {
            if (this.searchRun.queue.isCurrent(attemptNumber)) {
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
            await this.synthesis.offer(this.encounters);
        }
        await this.prepareIndex(patientUuid);
    }

    /** Gemma frees its reservation before the embedding model loads again: the
     * two models never sit in RAM together. */
    private async awaitSynthesisRelease(): Promise<void> {
        await this.synthesisTask;
    }

    /** The passages are already on screen: the answer writes in the background,
     * once the embedding model gave its RAM back. */
    private handOverToSynthesis(query: string, results: readonly SearchResult[]): void {
        void this.queueSynthesis(() => this.runSynthesis(query, results));
    }

    /** Runs one background synthesis after the previous one settled, a failure
     * logged instead of reaching the search. */
    private queueSynthesis(run: () => Promise<void>): Promise<void> {
        const guarded = async (): Promise<void> => {
            try {
                await run();
            } catch (error: unknown) {
                this.logger.warn('[PatientSearchState] synthesis failed', {
                    message: ErrorMessage.describe(error),
                });
            }
        };
        this.synthesisTask = this.synthesisTask.then(guarded);

        return this.synthesisTask;
    }

    /** The embedding model gave way to the synthesis: the next search loads it
     * again, the results staying on screen behind the preparation line. */
    private async reloadIndex(patientId: string): Promise<void> {
        this.preparation = this.presenter.getPreparingNotice();
        const content = this.getContent();
        if (content !== null) {
            this.publish(content);
        }
        await this.prepareIndex(patientId);
    }

    /** Offers the synthesis of a search, then writes it on its own when nothing blocks it. */
    private async runSynthesis(query: string, results: readonly SearchResult[]): Promise<void> {
        await this.synthesis.offer(this.encounters, query, results);
        if (results.length === 0 || !this.synthesis.hasOffer()) {
            return;
        }
        await this.writeAnswer();
    }

    /** Frees the embedding model first: Gemma and MiniLM never share the RAM. */
    private async writeAnswer(): Promise<void> {
        await this.releaseModel();
        await this.synthesis.launch();
    }
}

Container.register(
    PatientSearchState,
    () =>
        new PatientSearchState(
            Container.get(PatientSearchLoader),
            Container.get(PatientSearchPresenter),
            new SearchCollection(
                Container.get(TranscriptSearch),
                Container.get(SearchPreparation),
                Container.get(SearchQueue),
            ),
            Container.get(AppRouter),
            Container.get(AppLogger),
            Container.get(SynthesisState),
        ),
);
