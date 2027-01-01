jest.mock('@/Core/Container', () => ({
    Container: {
        register: jest.fn(),
        get: jest.fn(() => undefined),
    },
}));

import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import type { AppLogger } from '@/Core/AppLogger';
import type { AppRouter } from '@/Core/AppRouter';
import { RoutePath } from '@/Navigation';
import { Encounter, NamedPatient, Patient } from '@/Entity';
import { Localization } from '@/Localization';
import {
    type EmbeddingIndexPreparer,
    EncounterSearchResultCollection,
    PatientEvolution,
    SearchResult,
    SearchResultCollection,
    SearchResultProvenance,
    SearchResultScore,
    PatientIndexPreparation,
    PatientSearchRequest,
    CompletedSearch,
    type TranscriptSearch,
} from '@/Retrieval';
import type { EncounterRepository, PatientRepository } from '@/Repository';
import { PatientSearchLoader } from '@/ViewModel/PatientSearch/PatientSearchLoader';
import { PatientSearchPresenter } from '@/ViewModel/PatientSearch/PatientSearchPresenter';
import { PatientSearchState } from '@/ViewModel/PatientSearch/PatientSearchState';
import { SearchCollection } from '@/ViewModel/PatientSearch/Value/SearchCollection';
import { SearchPreparation } from '@/ViewModel/PatientSearch/SearchPreparation';
import { SearchQueue } from '@/ViewModel/PatientSearch/SearchQueue';
import { DateFormatter } from '@/ViewModel/PatientSearch/DateFormatter';
import { EvolutionFormatter } from '@/ViewModel/PatientSearch/EvolutionFormatter';
import { NoticeFormatter } from '@/ViewModel/PatientSearch/NoticeFormatter';
import { SearchResultFormatter } from '@/ViewModel/PatientSearch/SearchResultFormatter';
import { SearchResultQuoteFormatter } from '@/ViewModel/PatientSearch/SearchResultQuoteFormatter';
import type { SynthesisState } from '@/ViewModel/PatientSearch/Synthesis/SynthesisState';
import { SourceView } from '@/ViewModel/PatientSearch/Synthesis/Value/SourceView';
import type { ThemeFormatter } from '@/ViewModel/PatientSearch/ThemeFormatter';
import { StartFormatter } from '@/ViewModel/PatientSearch/StartFormatter';
import { PatientFormatter } from '@/ViewModel/Wording/PatientFormatter';
import type { EncounterHeadingFormatter } from '@/ViewModel/Wording/EncounterHeadingFormatter';
import type { PatientIdentityReader } from '@/Service/PatientIdentityReader';
import { EvolutionEntryKind } from '@/ViewModel/PatientSearch/Value/EvolutionEntryKind';
import { NoticeKind } from '@/ViewModel/PatientSearch/Value/NoticeKind';
import { NoticeView } from '@/ViewModel/PatientSearch/Value/NoticeView';
import { PatientSearchScreenView } from '@/ViewModel/PatientSearch/Value/PatientSearchScreenView';
import type { PatientSearchView } from '@/ViewModel/PatientSearch/Value/PatientSearchView';
import { CompletedSearchView } from '@/ViewModel/PatientSearch/Value/CompletedSearchView';
import { ResultTab } from '@/ViewModel/PatientSearch/Value/ResultTab';
import { StartView } from '@/ViewModel/PatientSearch/Value/StartView';
import { FailedScreen } from '@/ViewModel/ScreenLoad/FailedScreen';
import { LoadingScreen } from '@/ViewModel/ScreenLoad/LoadingScreen';
import { ScreenLoadVerdict } from '@/ViewModel/ScreenLoad/ScreenLoadVerdict';

dayjs.extend(utc);

const localization = new Localization();
const LL = localization.getLL();

const dateFormatter = new DateFormatter(localization);
const startFormatter = new StartFormatter(localization, dateFormatter, { getSection: () => null } as unknown as ThemeFormatter);
const passageFormatter = new SearchResultFormatter(localization, dateFormatter, new SearchResultQuoteFormatter());
const evolutionFormatter = new EvolutionFormatter(localization, dateFormatter, passageFormatter);
const noticeFormatter = new NoticeFormatter(localization);
const presenter = new PatientSearchPresenter(
    localization,
    startFormatter,
    evolutionFormatter,
    noticeFormatter,
    passageFormatter,
    new PatientFormatter(localization, {} as unknown as EncounterHeadingFormatter),
);

const screenOf = (state: PatientSearchState): PatientSearchScreenView => {
    const load = state.view$.get();
    if (load.verdict !== ScreenLoadVerdict.Ready) {
        throw new Error(`Expected a ready screen, got ${load.verdict}`);
    }

    return load.view;
};

const contentOf = (state: PatientSearchState): PatientSearchView => screenOf(state).content;

const makeLogger = (): AppLogger =>
    ({ debug: jest.fn(), error: jest.fn(), info: jest.fn(), warn: jest.fn() }) as unknown as AppLogger;

const ENCOUNTER_NEW = new Encounter({
    therapistId: 'therapist-1',
    uuid: 'enc-new',
    patientId: 'patient-1',
    createdAt: dayjs.utc('2026-11-04T10:00:00Z'),
});
const ENCOUNTER_OLD = new Encounter({
    therapistId: 'therapist-1',
    uuid: 'enc-old',
    patientId: 'patient-1',
    createdAt: dayjs.utc('2026-06-24T10:00:00Z'),
});
const ENCOUNTER_SINGLE = new Encounter({
    therapistId: 'therapist-1',
    uuid: 'enc-single',
    patientId: 'patient-1',
    createdAt: dayjs.utc('2026-06-24T10:00:00Z'),
});

const hitOf = (options: { chunkId?: string; encounterId?: string; startMs?: number } = {}): SearchResult =>
    new SearchResult(
        new SearchResultProvenance(
            options.chunkId ?? 'chunk-1',
            options.encounterId ?? 'enc-old',
            options.startMs ?? 134_000,
            (options.startMs ?? 134_000) + 5_000,
        ),
        'patient-1',
        'We met on Sunday, it was tense.',
        'patient',
        new SearchResultScore(true, 0.8, 0.03),
    );

const searchResultOf = (
    options: { hits?: SearchResult[]; evolutionHits?: SearchResult[] } = {},
): CompletedSearch => {
    const hits = options.hits ?? [hitOf()];
    const evolutionHits = options.evolutionHits ?? [hitOf({ encounterId: 'enc-old' })];

    return new CompletedSearch(
        new SearchResultCollection(hits, 10, 2),
        new PatientEvolution(
            [
                new EncounterSearchResultCollection('enc-old', true, evolutionHits),
                new EncounterSearchResultCollection('enc-new', true, []),
            ],
            2,
            2,
        ),
    );
};

const makeState = (
    options: {
        encounters?: Encounter[];
        patients?: Patient[];
        preparation?: PatientIndexPreparation;
        prepareError?: Error;
        searchResult?: CompletedSearch;
        searchError?: Error;
    } = {},
) => {
    const logger = makeLogger();
    const patients = options.patients ?? [
        new Patient({ uuid: 'patient-0', displayRank: 1 }),
        new Patient({ uuid: 'patient-1', displayRank: 2 }),
    ];
    const patientRepository = {
        findOne: jest.fn(
            async ({ uuid }: { uuid: string }) => patients.find((patient) => patient.getUuid() === uuid) ?? null,
        ),
    };
    const encounterRepository = {
        findByPatient: jest.fn().mockResolvedValue(options.encounters ?? [ENCOUNTER_NEW, ENCOUNTER_OLD]),
    };
    const searchPatient = jest.fn().mockResolvedValue(options.searchResult ?? searchResultOf());
    if (options.searchError !== undefined) {
        searchPatient.mockRejectedValue(options.searchError);
    }
    const prepare = jest
        .fn()
        .mockResolvedValue(options.preparation ?? new PatientIndexPreparation(true, 2, 2));
    if (options.prepareError !== undefined) {
        prepare.mockRejectedValue(options.prepareError);
    }
    const releaseModel = jest.fn().mockResolvedValue(undefined);
    const indexPreparer = { prepare, releaseModel };
    const appRouter = { back: jest.fn(), open: jest.fn() };
    const synthesis = {
        clear: jest.fn(),
        hasOffer: jest.fn(() => false),
        launch: jest.fn(async () => undefined),
        offer: jest.fn(),
        stopWriting: jest.fn(),
    };
    const loader = new PatientSearchLoader(
        patientRepository as unknown as PatientRepository,
        encounterRepository as unknown as EncounterRepository,
        {
            readFor: async (patient: Patient) => new NamedPatient(patient.getUuid(), 'Subject Lotus'),
        } as unknown as PatientIdentityReader,
    );
    const state = new PatientSearchState(
        loader,
        presenter,
        new SearchCollection(
            { searchPatient } as unknown as TranscriptSearch,
            new SearchPreparation(indexPreparer as unknown as EmbeddingIndexPreparer),
            new SearchQueue(),
        ),
        appRouter as unknown as AppRouter,
        logger,
        synthesis as unknown as SynthesisState,
    );

    return {
        state,
        synthesis,
        logger,
        encounterRepository,
        searchPatient,
        prepare,
        releaseModel,
        appRouter,
    };
};

const resultsOf = (state: PatientSearchState): CompletedSearchView => {
    const content = contentOf(state);
    if (!(content instanceof CompletedSearchView)) {
        throw new Error(`Expected results, got ${content.kind}`);
    }

    return content;
};

const noticeKindOf = (state: PatientSearchState): NoticeKind | null => {
    const content = contentOf(state);

    return content instanceof NoticeView ? content.noticeKind : null;
};

class Deferred<TValue> {
    public readonly promise: Promise<TValue>;
    public resolve: (value: TValue) => void = () => undefined;

    public constructor() {
        this.promise = new Promise<TValue>((resolve) => {
            this.resolve = resolve;
        });
    }
}

const logCalls = (logger: AppLogger): string =>
    JSON.stringify([...Object.values(logger)].flatMap((method) => (method as jest.Mock).mock.calls));

const flush = async (): Promise<void> => {
    await new Promise<void>((resolve) => {
        setTimeout(resolve, 0);
    });
};

describe('PatientSearchState', () => {
    it('starts on the loading screen with an empty search', () => {
        const { state } = makeState();

        expect(state.view$.get()).toBeInstanceOf(LoadingScreen);
        expect(state.query$.get()).toBe('');
        expect(state.isPassagesExpanded$.get()).toBe(false);
        expect(state.selectedTab$.get()).toBe(ResultTab.Passages);
    });

    describe('load', () => {
        it('prepares the index and shows the start with the covered encounters', async () => {
            const { state, prepare } = makeState({ preparation: new PatientIndexPreparation(true, 1, 2) });

            await state.load('patient-1');

            expect(prepare).toHaveBeenCalledWith('patient-1');
            expect(contentOf(state)).toBeInstanceOf(StartView);
            expect(screenOf(state).backLabel).toBe('Subject Lotus');
            expect(screenOf(state).placeholder).toBe(LL.patientSearch.placeholder());
            expect(screenOf(state).preparation?.label).toBe(LL.patientSearch.partialOne({ total: 2 }));
        });

        it('shows the usable start with the preparing line while the index is still building', async () => {
            const { state, prepare } = makeState();
            const preparation = new Deferred<PatientIndexPreparation>();
            prepare.mockReturnValue(preparation.promise);

            const loading = state.load('patient-1');
            await flush();

            expect(contentOf(state)).toBeInstanceOf(StartView);
            expect(screenOf(state).isFieldEnabled()).toBe(true);
            expect(screenOf(state).preparation?.label).toBe(LL.patientSearch.preparing());

            preparation.resolve(new PatientIndexPreparation(true, 2, 2));
            await loading;

            expect(screenOf(state).preparation).toBeNull();
        });

        it('turns the field off when the embedding model is missing', async () => {
            const { state } = makeState({ preparation: new PatientIndexPreparation(false, 0, 2) });

            await state.load('patient-1');

            expect(noticeKindOf(state)).toBe(NoticeKind.ModelUnavailable);
            expect(screenOf(state).isFieldEnabled()).toBe(false);
            expect(screenOf(state).preparation).toBeNull();
        });

        it('reports a preparation failure inside the page', async () => {
            const { state, logger } = makeState({ prepareError: new Error('prepare failed') });

            await state.load('patient-1');

            expect(noticeKindOf(state)).toBe(NoticeKind.Failure);
            expect(screenOf(state).preparation).toBeNull();
            expect(logger.error).toHaveBeenCalledWith('[PatientSearchState] preparation failed', {
                patientUuid: 'patient-1',
                message: 'prepare failed',
            });
        });

        it('reports an unknown subject as the screen failure', async () => {
            const { state, prepare } = makeState();

            await state.load('patient-unknown');

            const load = state.view$.get();
            expect(load).toBeInstanceOf(FailedScreen);
            expect((load as FailedScreen).message).toBe(LL.patientSearch.failureTitle());
            expect(prepare).not.toHaveBeenCalled();
        });

        it('ignores a preparation and a preparation failure that end after the screen moved to another subject', async () => {
            const { state, prepare } = makeState({
                patients: [
                    new Patient({ uuid: 'patient-1', displayRank: 1 }),
                    new Patient({ uuid: 'patient-2', displayRank: 2 }),
                ],
            });
            const first = new Deferred<PatientIndexPreparation>();
            prepare.mockReturnValueOnce(first.promise);
            prepare.mockImplementationOnce(async () => {
                await first.promise;
                throw new Error('late failure');
            });

            const firstLoad = state.load('patient-1');
            await flush();
            const secondLoad = state.load('patient-2');
            await flush();
            await state.load('patient-1');
            first.resolve(new PatientIndexPreparation(false, 0, 2));
            await Promise.all([firstLoad, secondLoad]);

            expect(contentOf(state)).toBeInstanceOf(StartView);
            expect(screenOf(state).preparation).toBeNull();
        });

        it('ignores a subject read after the screen was left', async () => {
            const { state, encounterRepository, prepare } = makeState();
            const encounters = new Deferred<Encounter[]>();
            encounterRepository.findByPatient.mockReturnValue(encounters.promise);

            const loading = state.load('patient-1');
            state.close();
            encounters.resolve([ENCOUNTER_OLD]);
            await loading;

            expect(prepare).not.toHaveBeenCalled();
            expect(state.view$.get()).toBeInstanceOf(LoadingScreen);
        });

        it('keeps the results, the tab and the query when the same subject regains focus', async () => {
            const { state, prepare } = makeState();
            await state.load('patient-1');
            await state.search('sister');
            state.selectTab(ResultTab.Evolution);
            state.togglePassages();
            const preparation = new Deferred<PatientIndexPreparation>();
            prepare.mockReturnValue(preparation.promise);

            const resuming = state.load('patient-1');
            await flush();

            expect(contentOf(state)).toBeInstanceOf(CompletedSearchView);
            expect(screenOf(state).preparation).toBeNull();
            preparation.resolve(new PatientIndexPreparation(true, 2, 2));
            await resuming;
            expect(prepare).toHaveBeenCalledTimes(2);
            expect(contentOf(state)).toBeInstanceOf(CompletedSearchView);
            expect(state.selectedTab$.get()).toBe(ResultTab.Evolution);
            expect(state.isPassagesExpanded$.get()).toBe(true);
            expect(state.query$.get()).toBe('sister');
        });

        it('keeps the results, the tab and the query across a visit to one encounter', async () => {
            const { state, prepare, releaseModel } = makeState();
            await state.load('patient-1');
            await state.search('sister');
            state.selectTab(ResultTab.Evolution);
            state.togglePassages();
            const results = contentOf(state);

            await state.dispose();

            expect(releaseModel).toHaveBeenCalledTimes(1);
            expect(state.view$.get().verdict).toBe(ScreenLoadVerdict.Ready);
            expect(contentOf(state)).toBe(results);

            const preparation = new Deferred<PatientIndexPreparation>();
            prepare.mockReturnValue(preparation.promise);
            const resuming = state.load('patient-1');
            await flush();
            expect(contentOf(state)).toBe(results);
            preparation.resolve(new PatientIndexPreparation(true, 2, 2));
            await resuming;

            expect(contentOf(state)).toBe(results);
            expect(state.selectedTab$.get()).toBe(ResultTab.Evolution);
            expect(state.isPassagesExpanded$.get()).toBe(true);
            expect(state.query$.get()).toBe('sister');
        });

        it('comes back to a usable start once the missing model is installed', async () => {
            const { state, prepare } = makeState({ preparation: new PatientIndexPreparation(false, 0, 2) });
            await state.load('patient-1');
            prepare.mockResolvedValue(new PatientIndexPreparation(true, 2, 2));

            await state.load('patient-1');

            expect(contentOf(state)).toBeInstanceOf(StartView);
            expect(screenOf(state).isFieldEnabled()).toBe(true);
        });
    });

    describe('search', () => {
        it('searches the whole subject once and shows the passages first', async () => {
            const { state, searchPatient } = makeState();
            await state.load('patient-1');

            await state.search('  sister  ');

            const request = searchPatient.mock.calls[0][1] as PatientSearchRequest;
            expect(searchPatient).toHaveBeenCalledTimes(1);
            expect(searchPatient.mock.calls[0][0]).toBe('sister');
            expect(request).toBeInstanceOf(PatientSearchRequest);
            expect(request.patientId).toBe('patient-1');
            expect(state.query$.get()).toBe('sister');
            expect(state.selectedTab$.get()).toBe(ResultTab.Passages);
            expect(resultsOf(state).passages.passages).toHaveLength(1);
            expect(resultsOf(state).evolution?.entries).toHaveLength(2);
        });

        it('shows both tabs from the single search result', async () => {
            const { state } = makeState({
                searchResult: new CompletedSearch(
                    new SearchResultCollection([hitOf({ encounterId: 'enc-new' })], 10, 2),
                    new PatientEvolution(
                        [
                            new EncounterSearchResultCollection('enc-old', true, []),
                            new EncounterSearchResultCollection('enc-new', true, [
                                hitOf({ encounterId: 'enc-new', chunkId: 'chunk-new' }),
                            ]),
                        ],
                        2,
                        2,
                    ),
                ),
            });
            await state.load('patient-1');

            await state.search('sister');

            expect(resultsOf(state).evolution?.entries.map((entry) => entry.kind)).toEqual([
                EvolutionEntryKind.AbsentSingle,
                EvolutionEntryKind.Present,
            ]);
        });

        it('has no chronological reading for a single encounter', async () => {
            const { state, searchPatient } = makeState({ encounters: [ENCOUNTER_SINGLE] });
            await state.load('patient-1');

            await state.search('sister');

            expect(searchPatient).toHaveBeenCalledTimes(1);
            expect(resultsOf(state).evolution).toBeNull();
        });

        it('derives the covered encounters from the evolution counts', async () => {
            const { state } = makeState({
                searchResult: new CompletedSearch(
                    new SearchResultCollection([hitOf()], 10, 2),
                    new PatientEvolution(
                        [new EncounterSearchResultCollection('enc-old', true, [hitOf()])],
                        1,
                        2,
                    ),
                ),
            });
            await state.load('patient-1');

            await state.search('sister');

            expect(screenOf(state).preparation?.label).toBe(LL.patientSearch.partialOne({ total: 2 }));
        });

        it('ignores a blank query and a query before the subject is loaded', async () => {
            const { state, searchPatient } = makeState();
            await state.search('sister');
            await state.load('patient-1');

            await state.search('   ');

            expect(searchPatient).not.toHaveBeenCalled();
        });

        it('shows the empty notice when no passage is found', async () => {
            const { state, searchPatient } = makeState({
                searchResult: new CompletedSearch(
                    new SearchResultCollection([], 0, 0),
                    new PatientEvolution([], 0, 2),
                ),
            });
            await state.load('patient-1');

            await state.search('unknown theme');

            expect(noticeKindOf(state)).toBe(NoticeKind.Empty);
            expect(searchPatient).toHaveBeenCalledTimes(1);
        });

        it('shows the failure notice when the search throws', async () => {
            const { state, logger } = makeState({ searchError: new Error('search failed') });
            await state.load('patient-1');

            await state.search('sister');

            expect(noticeKindOf(state)).toBe(NoticeKind.Failure);
            expect(state.isSearching$.get()).toBe(false);
            expect(logger.error).toHaveBeenCalledWith('[PatientSearchState] search failed', {
                patientUuid: 'patient-1',
                message: 'search failed',
            });
        });

        it('keeps the query out of every log call', async () => {
            const { state, logger } = makeState();
            await state.load('patient-1');

            await state.search('secret words about their sister');

            expect(logCalls(logger)).not.toContain('secret words about their sister');
        });

        it('waits for the running preparation, then searches', async () => {
            const { state, prepare, searchPatient } = makeState();
            const preparation = new Deferred<PatientIndexPreparation>();
            prepare.mockReturnValue(preparation.promise);
            const loading = state.load('patient-1');
            await flush();

            const searching = state.search('sister');
            await flush();
            expect(state.isSearching$.get()).toBe(true);
            expect(searchPatient).not.toHaveBeenCalled();
            preparation.resolve(new PatientIndexPreparation(true, 2, 2));
            await Promise.all([loading, searching]);

            expect(searchPatient).toHaveBeenCalledTimes(1);
            expect(state.isSearching$.get()).toBe(false);
        });

        it('runs the latest of two searches typed during the preparation', async () => {
            const { state, prepare, searchPatient } = makeState();
            const preparation = new Deferred<PatientIndexPreparation>();
            prepare.mockReturnValue(preparation.promise);
            const loading = state.load('patient-1');
            await flush();

            const first = state.search('sister');
            const second = state.search('sleep');
            preparation.resolve(new PatientIndexPreparation(true, 2, 2));
            await Promise.all([loading, first, second]);

            expect(searchPatient.mock.calls.map(([query]) => query)).toEqual(['sleep']);
        });

        it('never overlaps two searches and drops the overtaken result', async () => {
            const { state, searchPatient } = makeState();
            await state.load('patient-1');
            const firstResult = new Deferred<CompletedSearch>();
            searchPatient.mockReturnValueOnce(firstResult.promise);

            const first = state.search('sister');
            await flush();
            const second = state.search('sleep');
            await flush();
            expect(searchPatient).toHaveBeenCalledTimes(1);
            searchPatient.mockResolvedValueOnce(searchResultOf({ hits: [] }));
            firstResult.resolve(searchResultOf());
            await Promise.all([first, second]);

            expect(noticeKindOf(state)).toBe(NoticeKind.Empty);
            expect(state.query$.get()).toBe('sleep');
        });

        it('does not search without the embedding model', async () => {
            const { state, searchPatient } = makeState({ preparation: new PatientIndexPreparation(false, 0, 2) });
            await state.load('patient-1');

            await state.search('sister');

            expect(searchPatient).not.toHaveBeenCalled();
            expect(noticeKindOf(state)).toBe(NoticeKind.ModelUnavailable);
            expect(state.isSearching$.get()).toBe(false);
        });

        it('reads as a failure on an index that never got ready', async () => {
            const { state } = makeState({ prepareError: new Error('prepare failed') });
            await state.load('patient-1');
            state.clearSearch();

            await state.search('sister');

            expect(noticeKindOf(state)).toBe(NoticeKind.Failure);
        });
    });

    describe('clearSearch and setQuery', () => {
        it('goes back to the start and forgets the results', async () => {
            const { state } = makeState();
            await state.load('patient-1');
            await state.search('sister');
            state.selectTab(ResultTab.Evolution);

            state.clearSearch();

            expect(contentOf(state)).toBeInstanceOf(StartView);
            expect(state.query$.get()).toBe('');
            expect(state.selectedTab$.get()).toBe(ResultTab.Passages);
        });

        it('drops the search still running', async () => {
            const { state, searchPatient } = makeState();
            await state.load('patient-1');
            const result = new Deferred<CompletedSearch>();
            searchPatient.mockReturnValue(result.promise);

            const searching = state.search('sister');
            await flush();
            state.clearSearch();
            result.resolve(searchResultOf());
            await searching;

            expect(contentOf(state)).toBeInstanceOf(StartView);
            expect(state.isSearching$.get()).toBe(false);
        });

        it('leaves the loading screen and the missing model in place', async () => {
            const { state } = makeState({ preparation: new PatientIndexPreparation(false, 0, 2) });
            state.clearSearch();
            expect(state.view$.get()).toBeInstanceOf(LoadingScreen);
            await state.load('patient-1');

            state.clearSearch();

            expect(noticeKindOf(state)).toBe(NoticeKind.ModelUnavailable);
        });

        it('keeps the typed text without searching', async () => {
            const { state, searchPatient } = makeState();
            await state.load('patient-1');

            state.setQuery('slee');

            expect(state.query$.get()).toBe('slee');
            expect(searchPatient).not.toHaveBeenCalled();
        });

        it('clears the search once the field is emptied by hand', async () => {
            const { state } = makeState();
            await state.load('patient-1');
            await state.search('sister');

            state.setQuery('');

            expect(contentOf(state)).toBeInstanceOf(StartView);
        });
    });

    describe('showEncounterPassages', () => {
        const twoHitsResult = (): CompletedSearch =>
            searchResultOf({ evolutionHits: [hitOf({ chunkId: 'chunk-a' }), hitOf({ chunkId: 'chunk-b' })] });

        it('expands the passages of one encounter already loaded, without searching again', async () => {
            const { state, searchPatient } = makeState({ searchResult: twoHitsResult() });
            await state.load('patient-1');
            await state.search('sister');
            state.setQuery('sister and');
            expect(resultsOf(state).evolution?.entries[0].passages.map((passage) => passage.target.chunkId)).toEqual([
                'chunk-a',
            ]);
            expect(resultsOf(state).evolution?.entries[0].passageCountLabel).toBe(
                LL.patientSearch.seePassages({ count: 2 }),
            );

            state.showEncounterPassages('enc-old');

            expect(searchPatient).toHaveBeenCalledTimes(1);
            expect(resultsOf(state).evolution?.entries[0].passages.map((passage) => passage.target.chunkId)).toEqual([
                'chunk-a',
                'chunk-b',
            ]);
            expect(resultsOf(state).evolution?.entries[0].passageCountLabel).toBeNull();
        });

        it('keeps the row expanded once and ignores a second opening', async () => {
            const { state, searchPatient } = makeState({ searchResult: twoHitsResult() });
            await state.load('patient-1');
            await state.search('sister');

            state.showEncounterPassages('enc-old');
            const expanded = resultsOf(state);
            state.showEncounterPassages('enc-old');

            expect(resultsOf(state)).toBe(expanded);
            expect(searchPatient).toHaveBeenCalledTimes(1);
        });

        it('forgets the expanded rows on a new search', async () => {
            const { state } = makeState({ searchResult: twoHitsResult() });
            await state.load('patient-1');
            await state.search('sister');
            state.showEncounterPassages('enc-old');

            await state.search('sleep');

            expect(resultsOf(state).evolution?.entries[0].passages.map((passage) => passage.target.chunkId)).toEqual([
                'chunk-a',
            ]);
        });

        it('does nothing without results', async () => {
            const { state, searchPatient } = makeState();
            await state.load('patient-1');

            state.showEncounterPassages('enc-old');

            expect(searchPatient).not.toHaveBeenCalled();
            expect(contentOf(state)).toBeInstanceOf(StartView);
        });
    });

    describe('tabs and navigation', () => {
        it('selects a tab and toggles the expanded passages', () => {
            const { state } = makeState();

            state.selectTab(ResultTab.Evolution);
            state.togglePassages();

            expect(state.selectedTab$.get()).toBe(ResultTab.Evolution);
            expect(state.isPassagesExpanded$.get()).toBe(true);
            state.togglePassages();
            expect(state.isPassagesExpanded$.get()).toBe(false);
        });

        it('opens the encounter at the passage start time', () => {
            const { state, appRouter } = makeState();

            state.openEncounterAt('enc-old', 134_000);

            expect(appRouter.open).toHaveBeenCalledWith(RoutePath.ENCOUNTER, {
                encounterUuid: 'enc-old',
                focusStartMs: 134_000,
            });
        });

        it('opens the models', () => {
            const { state, appRouter } = makeState();

            state.openModels();

            expect(appRouter.open).toHaveBeenCalledWith(RoutePath.MODELS);
        });

        it('goes back to the subject sheet from the results', async () => {
            const { state, appRouter } = makeState();
            await state.load('patient-1');
            await state.search('sister');

            state.goBack();

            expect(appRouter.back).toHaveBeenCalledTimes(1);
        });
    });

    describe('retry, close and dispose', () => {
        it('searches again after a failed search', async () => {
            const { state, searchPatient } = makeState();
            await state.load('patient-1');
            searchPatient.mockRejectedValueOnce(new Error('search failed'));
            await state.search('sister');

            await state.retry();

            expect(contentOf(state)).toBeInstanceOf(CompletedSearchView);
        });

        it('prepares again after a failed preparation', async () => {
            const { state, prepare } = makeState();
            prepare.mockRejectedValueOnce(new Error('prepare failed'));
            await state.load('patient-1');

            await state.retry();

            expect(prepare).toHaveBeenCalledTimes(2);
            expect(contentOf(state)).toBeInstanceOf(StartView);
        });

        it('loads again after a failed load', async () => {
            const { state, encounterRepository } = makeState();
            encounterRepository.findByPatient.mockRejectedValueOnce(new Error('read failed'));
            await state.load('patient-1');
            expect(state.view$.get()).toBeInstanceOf(FailedScreen);

            await state.retry();

            expect(contentOf(state)).toBeInstanceOf(StartView);
        });

        it('ignores retry before the subject is loaded', async () => {
            const { state, prepare } = makeState();

            await state.retry();

            expect(prepare).not.toHaveBeenCalled();
        });

        it('forgets the search once the screen is left', async () => {
            const { state } = makeState();
            await state.load('patient-1');
            await state.search('sister');

            state.close();
            await state.load('patient-1');

            expect(contentOf(state)).toBeInstanceOf(StartView);
            expect(state.query$.get()).toBe('');
        });

        it('releases the embedding model on dispose', async () => {
            const { state, releaseModel } = makeState();

            await state.dispose();

            expect(releaseModel).toHaveBeenCalledTimes(1);
        });

        it('releases the embedding model a preparation takes when the screen was left before it ended', async () => {
            const { state, prepare, releaseModel } = makeState();
            const preparation = new Deferred<PatientIndexPreparation>();
            prepare.mockReturnValue(preparation.promise);
            const loading = state.load('patient-1');
            await flush();

            await state.dispose();

            expect(releaseModel).toHaveBeenCalledTimes(1);
            expect(contentOf(state)).toBeInstanceOf(StartView);

            preparation.resolve(new PatientIndexPreparation(true, 2, 2));
            await loading;

            expect(releaseModel).toHaveBeenCalledTimes(2);
            expect(screenOf(state).preparation?.label).toBe(LL.patientSearch.preparing());
        });

        it('keeps the model of the new focus when an older preparation ends late', async () => {
            const { state, prepare, releaseModel } = makeState();
            const first = new Deferred<PatientIndexPreparation>();
            prepare.mockReturnValueOnce(first.promise);
            const loading = state.load('patient-1');
            await flush();
            await state.dispose();

            const resuming = state.load('patient-1');
            const second = new Deferred<PatientIndexPreparation>();
            prepare.mockReturnValueOnce(second.promise);
            await flush();
            first.resolve(new PatientIndexPreparation(true, 2, 2));
            await loading;
            expect(releaseModel).toHaveBeenCalledTimes(1);

            second.resolve(new PatientIndexPreparation(true, 2, 2));
            await resuming;

            expect(releaseModel).toHaveBeenCalledTimes(1);
            expect(contentOf(state)).toBeInstanceOf(StartView);
            expect(screenOf(state).isFieldEnabled()).toBe(true);
        });

        it('logs a failed model release without throwing', async () => {
            const { state, releaseModel, logger } = makeState();
            releaseModel.mockRejectedValueOnce(new Error('release failed'));

            await state.dispose();

            expect(logger.warn).toHaveBeenCalledWith('[PatientSearchState] release model failed', {
                message: 'release failed',
            });
        });
    });
});

describe('PatientSearchState › synthesis', () => {
    it('offers the summaries at the start, then the passages of a search', async () => {
        const { state, synthesis } = makeState();
        await state.load('patient-1');

        expect(synthesis.offer).toHaveBeenLastCalledWith([ENCOUNTER_NEW, ENCOUNTER_OLD]);

        await state.search('sunday');

        expect(synthesis.offer).toHaveBeenLastCalledWith([ENCOUNTER_NEW, ENCOUNTER_OLD], 'sunday', [
            expect.objectContaining({ provenance: expect.objectContaining({ chunkId: 'chunk-1' }) }),
        ]);
    });

    it('stops a running synthesis as soon as a new search starts', async () => {
        const { state, synthesis } = makeState();
        await state.load('patient-1');
        synthesis.clear.mockClear();

        const search = state.search('sunday');

        expect(synthesis.clear).toHaveBeenCalledTimes(1);
        await search;
    });

    it('publishes the results, frees the embedding model, then writes the synthesis', async () => {
        const { state, synthesis, releaseModel } = makeState();
        synthesis.hasOffer.mockReturnValue(true);
        const order: string[] = [];
        let shownAtRelease: PatientSearchView | null = null;
        let isSearchingAtRelease = true;
        releaseModel.mockImplementation(async () => {
            shownAtRelease = contentOf(state);
            isSearchingAtRelease = state.isSearching$.get();
            order.push('release');
        });
        synthesis.launch.mockImplementation(async () => {
            order.push('launch');
        });
        await state.load('patient-1');

        await state.search('sunday');
        await flush();

        expect(shownAtRelease).toBeInstanceOf(CompletedSearchView);
        expect(isSearchingAtRelease).toBe(false);
        expect(order).toEqual(['release', 'launch']);
        expect(synthesis.offer).toHaveBeenLastCalledWith([ENCOUNTER_NEW, ENCOUNTER_OLD], 'sunday', [
            expect.objectContaining({ provenance: expect.objectContaining({ chunkId: 'chunk-1' }) }),
        ]);
        expect(state.isSearching$.get()).toBe(false);
    });

    it('keeps the embedding model when the synthesis is not offered', async () => {
        const { state, synthesis, releaseModel } = makeState();
        await state.load('patient-1');
        releaseModel.mockClear();

        await state.search('sunday');
        await flush();

        expect(releaseModel).not.toHaveBeenCalled();
        expect(synthesis.launch).not.toHaveBeenCalled();
        expect(resultsOf(state).passages.passages).toHaveLength(1);
    });

    it('offers without writing when the search found nothing', async () => {
        const { state, synthesis, releaseModel } = makeState({ searchResult: searchResultOf({ hits: [] }) });
        synthesis.hasOffer.mockReturnValue(true);
        await state.load('patient-1');
        releaseModel.mockClear();

        await state.search('sunday');
        await flush();

        expect(synthesis.offer).toHaveBeenLastCalledWith([ENCOUNTER_NEW, ENCOUNTER_OLD], 'sunday', []);
        expect(releaseModel).not.toHaveBeenCalled();
        expect(synthesis.launch).not.toHaveBeenCalled();
    });

    it('waits for the writing to stop before reloading the embedding model on a new search', async () => {
        const { state, synthesis, prepare, searchPatient } = makeState();
        synthesis.hasOffer.mockReturnValue(true);
        let releaseWrite: () => void = () => undefined;
        const writeGate = new Promise<void>((resolve) => {
            releaseWrite = resolve;
        });
        synthesis.launch.mockImplementation(async () => {
            await writeGate;
        });
        await state.load('patient-1');
        prepare.mockClear();

        await state.search('sunday');
        await flush();
        expect(synthesis.launch).toHaveBeenCalledTimes(1);
        searchPatient.mockClear();

        const second = state.search('monday');
        await flush();
        expect(searchPatient).not.toHaveBeenCalled();
        expect(prepare).not.toHaveBeenCalled();

        releaseWrite();
        await second;
        expect(prepare).toHaveBeenCalledTimes(1);
        expect(searchPatient).toHaveBeenCalledTimes(1);
        expect(prepare.mock.invocationCallOrder[0]).toBeLessThan(searchPatient.mock.invocationCallOrder[0]);
    });

    it('stops the writing on dispose and frees the embedding model once the write is over', async () => {
        const { state, synthesis, releaseModel } = makeState();
        synthesis.hasOffer.mockReturnValue(true);
        let releaseWrite: () => void = () => undefined;
        const writeGate = new Promise<void>((resolve) => {
            releaseWrite = resolve;
        });
        synthesis.launch.mockImplementation(async () => {
            await writeGate;
        });
        await state.load('patient-1');

        await state.search('sunday');
        await flush();
        releaseModel.mockClear();

        const disposing = state.dispose();
        expect(synthesis.stopWriting).toHaveBeenCalledTimes(1);
        await flush();
        expect(releaseModel).not.toHaveBeenCalled();

        releaseWrite();
        await disposing;
        expect(releaseModel).toHaveBeenCalledTimes(1);
    });

    it('keeps the results when the synthesis fails', async () => {
        const { state, synthesis, logger } = makeState();
        synthesis.hasOffer.mockReturnValue(true);
        synthesis.launch.mockRejectedValue(new Error('gemma down'));
        await state.load('patient-1');

        await state.search('sunday');
        await flush();

        expect(logger.warn).toHaveBeenCalledWith('[PatientSearchState] synthesis failed', { message: 'gemma down' });
        expect(resultsOf(state).passages.passages).toHaveLength(1);

        await state.search('monday');

        expect(resultsOf(state).passages.passages).toHaveLength(1);
    });

    it('frees the embedding model before the synthesis the therapist asks for', async () => {
        const { state, synthesis, releaseModel } = makeState();
        await state.load('patient-1');
        const order: string[] = [];
        releaseModel.mockImplementation(async () => {
            order.push('release');
        });
        synthesis.launch.mockImplementation(async () => {
            order.push('launch');
        });

        await state.launchSynthesis();

        expect(order).toEqual(['release', 'launch']);
    });

    it('reloads the embedding model on the next search once the synthesis took its place', async () => {
        const { state, prepare, searchPatient } = makeState();
        await state.load('patient-1');
        await state.launchSynthesis();
        prepare.mockClear();
        searchPatient.mockClear();

        await state.search('sunday');

        expect(prepare).toHaveBeenCalledTimes(1);
        expect(searchPatient).toHaveBeenCalledTimes(1);
        expect(prepare.mock.invocationCallOrder[0]).toBeLessThan(searchPatient.mock.invocationCallOrder[0]);
    });

    it('opens a passage source at its time', () => {
        const { state, appRouter } = makeState();

        state.openSource(new SourceView(1, '24 Jun', '02:14', 'enc-old', 134_000));

        expect(appRouter.open).toHaveBeenCalledWith(RoutePath.ENCOUNTER, {
            encounterUuid: 'enc-old',
            focusStartMs: 134_000,
        });
    });

    it('opens a summary source on the summary tab', () => {
        const { state, appRouter } = makeState();

        state.openSource(new SourceView(1, '24 Jun', 'summary', 'enc-old', null));

        expect(appRouter.open).toHaveBeenCalledWith(RoutePath.ENCOUNTER, {
            encounterUuid: 'enc-old',
            isSummaryOpen: true,
        });
    });
});
