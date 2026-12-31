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
import { Encounter, Patient } from '@/Entity';
import { Localization } from '@/Localization';
import {
    EncounterThemePresence,
    EvolutionSearchResult,
    type EmbeddingIndexPreparer,
    PatientIndexPreparation,
    type TranscriptSearch,
    TranscriptSearchHit,
    TranscriptSearchRequest,
    TranscriptSearchResult,
} from '@/Retrieval';
import type { EncounterRepository, PatientRepository } from '@/Repository';
import { PatientSearchLoader } from '@/ViewModel/PatientSearch/PatientSearchLoader';
import { PatientSearchPresenter } from '@/ViewModel/PatientSearch/PatientSearchPresenter';
import { PatientSearchState } from '@/ViewModel/PatientSearch/PatientSearchState';
import { AskFormatter } from '@/ViewModel/PatientSearch/AskFormatter';
import { DateFormatter } from '@/ViewModel/PatientSearch/DateFormatter';
import { EvolutionFormatter } from '@/ViewModel/PatientSearch/EvolutionFormatter';
import { NoticeFormatter } from '@/ViewModel/PatientSearch/NoticeFormatter';
import { PassageFormatter } from '@/ViewModel/PatientSearch/PassageFormatter';
import { AskView } from '@/ViewModel/PatientSearch/Value/AskView';
import { EvolutionView } from '@/ViewModel/PatientSearch/Value/EvolutionView';
import { NoticeKind } from '@/ViewModel/PatientSearch/Value/NoticeKind';
import { PassagesView } from '@/ViewModel/PatientSearch/Value/PassagesView';
import { PatientSearchScreenView } from '@/ViewModel/PatientSearch/Value/PatientSearchScreenView';
import type { PatientSearchView } from '@/ViewModel/PatientSearch/Value/PatientSearchView';
import { FailedScreen } from '@/ViewModel/ScreenLoad/FailedScreen';
import { LoadingScreen } from '@/ViewModel/ScreenLoad/LoadingScreen';
import { ScreenLoadVerdict } from '@/ViewModel/ScreenLoad/ScreenLoadVerdict';

dayjs.extend(utc);

const localization = new Localization();
const LL = localization.getLL();

const dateFormatter = new DateFormatter(localization);
const askFormatter = new AskFormatter(localization, dateFormatter);
const passageFormatter = new PassageFormatter(localization, dateFormatter);
const evolutionFormatter = new EvolutionFormatter(localization, dateFormatter, passageFormatter);
const noticeFormatter = new NoticeFormatter(localization);
const presenter = new PatientSearchPresenter(
    askFormatter,
    evolutionFormatter,
    noticeFormatter,
    passageFormatter,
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

const hitOf = (options: { chunkId?: string; encounterId?: string; startMs?: number } = {}): TranscriptSearchHit =>
    new TranscriptSearchHit(
        options.chunkId ?? 'chunk-1',
        options.encounterId ?? 'enc-old',
        'patient-1',
        options.startMs ?? 134_000,
        (options.startMs ?? 134_000) + 5_000,
        'We met on Sunday, it was tense.',
        'patient',
        true,
        0.8,
        0.03,
    );

const makeState = (
    options: {
        encounters?: Encounter[];
        patients?: Patient[];
        preparation?: PatientIndexPreparation;
        prepareError?: Error;
        topKResult?: TranscriptSearchResult;
        evolutionResult?: EvolutionSearchResult;
        topKError?: Error;
        evolutionError?: Error;
    } = {},
) => {
    const logger = makeLogger();
    const patients = options.patients ?? [
        new Patient({ uuid: 'patient-0', displayRank: 1 }),
        new Patient({ uuid: 'patient-1', displayRank: 2 }),
    ];
    const patientRepository = {
        exists: jest.fn(async (patientUuid: string) =>
            patients.some((patient) => patient.getUuid() === patientUuid),
        ),
    };
    const encounterRepository = {
        findByPatient: jest.fn().mockResolvedValue(options.encounters ?? [ENCOUNTER_NEW, ENCOUNTER_OLD]),
    };
    const searchTopK = jest
        .fn()
        .mockResolvedValue(options.topKResult ?? new TranscriptSearchResult([hitOf()], 10, 2));
    const searchEvolution = jest
        .fn()
        .mockResolvedValue(
            options.evolutionResult ??
                new EvolutionSearchResult(
                    [
                        new EncounterThemePresence(
                            'enc-old',
                            true,
                            0.8,
                            true,
                            hitOf({ encounterId: 'enc-old' }),
                            1,
                        ),
                        new EncounterThemePresence('enc-new', true, 0.1, false, null, 0),
                    ],
                    2,
                    2,
                ),
        );
    if (options.topKError !== undefined) {
        searchTopK.mockRejectedValue(options.topKError);
    }
    if (options.evolutionError !== undefined) {
        searchEvolution.mockRejectedValue(options.evolutionError);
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
    const loader = new PatientSearchLoader(
        patientRepository as unknown as PatientRepository,
        encounterRepository as unknown as EncounterRepository,
    );
    const state = new PatientSearchState(
        loader,
        presenter,
        { searchTopK, searchEvolution } as unknown as TranscriptSearch,
        indexPreparer as unknown as EmbeddingIndexPreparer,
        appRouter as unknown as AppRouter,
        logger,
    );

    return {
        state,
        logger,
        encounterRepository,
        searchTopK,
        searchEvolution,
        prepare,
        releaseModel,
        appRouter,
    };
};

const logCalls = (logger: AppLogger): string =>
    JSON.stringify([...Object.values(logger)].flatMap((method) => (method as jest.Mock).mock.calls));

const flush = async (): Promise<void> => {
    await new Promise<void>((resolve) => {
        setTimeout(resolve, 0);
    });
};

describe('PatientSearchState', () => {
    it('starts on the loading reading', () => {
        const { state } = makeState();

        expect(state.view$.get()).toBeInstanceOf(LoadingScreen);
        expect(state.question$.get()).toBe('');
        expect(state.isPassagesExpanded$.get()).toBe(false);
    });

    describe('load', () => {
        it('prepares the embedding index and shows the ask screen with the partial notice', async () => {
            const { state, prepare } = makeState({
                preparation: new PatientIndexPreparation(true, 1, 2),
            });

            await state.load('patient-1');

            const reading = contentOf(state);
            expect(prepare).toHaveBeenCalledWith('patient-1');
            expect(reading).toBeInstanceOf(AskView);
            expect((reading as AskView).title).toBe(LL.subjectSearch.title());
            expect(screenOf(state).preparation?.title).toBe(LL.subjectSearch.readyOne({ total: 2 }));
        });

        it('shows the model unavailable notice when the embedding model is missing', async () => {
            const { state } = makeState({ preparation: new PatientIndexPreparation(false, 0, 2) });

            await state.load('patient-1');

            const reading = contentOf(state);
            expect(reading.constructor.name).toBe('NoticeView');
            expect((reading as { noticeKind: string }).noticeKind).toBe(NoticeKind.ModelUnavailable);
            expect(screenOf(state).preparation).toBeNull();
        });

        it('reports a preparation failure as the screen failure', async () => {
            const { state, logger } = makeState({ prepareError: new Error('prepare failed') });

            await state.load('patient-1');

            const load = state.view$.get();
            expect(load).toBeInstanceOf(FailedScreen);
            expect((load as FailedScreen).message).toBe(LL.subjectSearch.failureTitle());
            expect(logger.error).toHaveBeenCalledWith('[PatientSearchState] load failed', {
                patientUuid: 'patient-1',
                message: 'prepare failed',
            });
        });

        it('reports an unknown patient as the screen failure', async () => {
            const { state, prepare } = makeState();

            await state.load('patient-unknown');

            const load = state.view$.get();
            expect(load).toBeInstanceOf(FailedScreen);
            expect((load as FailedScreen).message).toBe(LL.subjectSearch.failureTitle());
            expect(prepare).not.toHaveBeenCalled();
        });

        it('shows the ask screen with the preparing notice while the index is still building', async () => {
            const { state, prepare } = makeState();
            let resolvePrepare = (preparation: PatientIndexPreparation): void => undefined;
            prepare.mockImplementation(
                () =>
                    new Promise<PatientIndexPreparation>((resolve) => {
                        resolvePrepare = resolve;
                    }),
            );

            const loading = state.load('patient-1');
            await flush();

            expect(contentOf(state)).toBeInstanceOf(AskView);
            expect(screenOf(state).preparation?.title).toBe(LL.subjectSearch.preparingTitle());

            resolvePrepare(new PatientIndexPreparation(true, 2, 2));
            await loading;
            expect(screenOf(state).preparation).toBeNull();
        });

        it('ignores a preparation that finishes after the screen moved to another subject', async () => {
            const { state, prepare } = makeState({
                patients: [
                    new Patient({ uuid: 'patient-1', displayRank: 1 }),
                    new Patient({ uuid: 'patient-2', displayRank: 2 }),
                ],
            });
            let resolveFirst = (preparation: PatientIndexPreparation): void => undefined;
            prepare.mockImplementationOnce(
                () =>
                    new Promise<PatientIndexPreparation>((resolve) => {
                        resolveFirst = resolve;
                    }),
            );

            const firstLoad = state.load('patient-1');
            await flush();
            await state.load('patient-2');
            resolveFirst(new PatientIndexPreparation(false, 0, 2));
            await firstLoad;

            expect(contentOf(state)).toBeInstanceOf(AskView);
            expect(screenOf(state).preparation).toBeNull();
        });
    });

    describe('ask', () => {
        it('runs the top-k search for the subject and shows the passage answer', async () => {
            const { state, searchTopK } = makeState();
            await state.load('patient-1');

            await state.ask('  their sister  ');

            expect(searchTopK).toHaveBeenCalledWith(
                'their sister',
                expect.any(TranscriptSearchRequest),
            );
            const options = searchTopK.mock.calls[0][1] as TranscriptSearchRequest;
            expect(options.patientId).toBe('patient-1');
            expect(options.encounterIds).toBeNull();
            expect(state.question$.get()).toBe('their sister');
            expect(contentOf(state)).toBeInstanceOf(PassagesView);
        });

        it('ignores a blank question', async () => {
            const { state, searchTopK } = makeState();
            await state.load('patient-1');

            await state.ask('   ');

            expect(searchTopK).not.toHaveBeenCalled();
        });

        it('ignores a question before the subject is loaded', async () => {
            const { state, searchTopK } = makeState();

            await state.ask('their sister');

            expect(searchTopK).not.toHaveBeenCalled();
        });

        it('shows the empty notice when no passage is found', async () => {
            const { state } = makeState({ topKResult: new TranscriptSearchResult([], 0, 0) });
            await state.load('patient-1');

            await state.ask('unknown theme');

            const reading = contentOf(state) as { noticeKind: string };
            expect(reading.noticeKind).toBe(NoticeKind.Empty);
        });

        it('shows the failure notice when the search throws', async () => {
            const { state, logger } = makeState({ topKError: new Error('search failed') });
            await state.load('patient-1');

            await state.ask('their sister');

            const reading = contentOf(state);
            expect((reading as { noticeKind: string }).noticeKind).toBe(NoticeKind.Failure);
            expect(logger.error).toHaveBeenCalledWith('[PatientSearchState] search failed', {
                patientUuid: 'patient-1',
                message: 'search failed',
            });
        });

        it('keeps the question out of every log call', async () => {
            const { state, logger } = makeState();

            await state.load('patient-1');
            await state.ask('secret question about their sister');

            expect(logCalls(logger)).not.toContain('secret question about their sister');
        });

        it('keeps the partial preparation notice on the passage answer', async () => {
            const { state } = makeState({ preparation: new PatientIndexPreparation(true, 1, 2) });
            await state.load('patient-1');

            await state.ask('their sister');

            expect(screenOf(state).preparation?.title).toBe(LL.subjectSearch.readyOne({ total: 2 }));
        });

        it('flags the search as running until the top-k search ends', async () => {
            const { state, searchTopK } = makeState();
            await state.load('patient-1');
            let resolveSearch = (result: TranscriptSearchResult): void => undefined;
            searchTopK.mockImplementation(
                () =>
                    new Promise<TranscriptSearchResult>((resolve) => {
                        resolveSearch = resolve;
                    }),
            );

            const pending = state.ask('their sister');
            expect(state.isSearching$.get()).toBe(true);
            await flush();

            resolveSearch(new TranscriptSearchResult([hitOf()], 10, 2));
            await pending;

            expect(state.isSearching$.get()).toBe(false);
        });

        it('ignores a second question while a search is running', async () => {
            const { state, searchTopK } = makeState();
            await state.load('patient-1');
            let resolveSearch = (result: TranscriptSearchResult): void => undefined;
            searchTopK.mockImplementation(
                () =>
                    new Promise<TranscriptSearchResult>((resolve) => {
                        resolveSearch = resolve;
                    }),
            );

            const pending = state.ask('their sister');
            await state.ask('sleep');

            expect(searchTopK).toHaveBeenCalledTimes(1);
            expect(state.question$.get()).toBe('their sister');
            resolveSearch(new TranscriptSearchResult([hitOf()], 10, 2));
            await pending;
        });

        it('waits for the running index preparation before searching', async () => {
            const { state, prepare, searchTopK } = makeState();
            let resolvePrepare = (preparation: PatientIndexPreparation): void => undefined;
            prepare.mockImplementation(
                () =>
                    new Promise<PatientIndexPreparation>((resolve) => {
                        resolvePrepare = resolve;
                    }),
            );
            const loading = state.load('patient-1');
            await flush();

            const pending = state.ask('their sister');
            expect(searchTopK).not.toHaveBeenCalled();
            resolvePrepare(new PatientIndexPreparation(true, 2, 2));
            await loading;
            await pending;

            expect(searchTopK).toHaveBeenCalledTimes(1);
        });

        it('does not search when the embedding model is unavailable', async () => {
            const { state, searchTopK } = makeState({ preparation: new PatientIndexPreparation(false, 0, 2) });
            await state.load('patient-1');

            await state.ask('their sister');

            expect(searchTopK).not.toHaveBeenCalled();
            expect(state.isSearching$.get()).toBe(false);
        });
    });

    describe('openEvolution', () => {
        it('runs the evolution search chronologically and derives the partial notice from its counts', async () => {
            const { state, searchEvolution } = makeState({
                evolutionResult: new EvolutionSearchResult(
                    [
                        new EncounterThemePresence('enc-old', true, 0.8, true, hitOf(), 1),
                        new EncounterThemePresence('enc-new', true, 0.1, false, null, 0),
                    ],
                    1,
                    2,
                ),
            });
            await state.load('patient-1');
            await state.ask('their sister');

            await state.openEvolution();

            expect(searchEvolution).toHaveBeenCalledWith('their sister', expect.anything());
            expect(contentOf(state)).toBeInstanceOf(EvolutionView);
            expect(screenOf(state).preparation?.title).toBe(LL.subjectSearch.readyOne({ total: 2 }));
        });

        it('shows the single encounter notice without calling the evolution search', async () => {
            const { state, searchEvolution } = makeState({ encounters: [ENCOUNTER_SINGLE] });
            await state.load('patient-1');
            await state.ask('their sister');

            await state.openEvolution();

            expect(searchEvolution).not.toHaveBeenCalled();
            expect((contentOf(state) as { noticeKind: string }).noticeKind).toBe(
                NoticeKind.SingleEncounter,
            );
        });

        it('ignores the evolution request without a question', async () => {
            const { state, searchEvolution } = makeState();
            await state.load('patient-1');

            await state.openEvolution();

            expect(searchEvolution).not.toHaveBeenCalled();
        });

        it('shows the failure notice when the evolution search throws', async () => {
            const { state } = makeState({ evolutionError: new Error('evolution failed') });
            await state.load('patient-1');
            await state.ask('their sister');

            await state.openEvolution();

            expect((contentOf(state) as { noticeKind: string }).noticeKind).toBe(
                NoticeKind.Failure,
            );
        });
    });

    describe('showEncounterPassages', () => {
        it('narrows the passage search to the requested encounter', async () => {
            const { state, searchTopK } = makeState();
            await state.load('patient-1');
            await state.ask('their sister');

            await state.showEncounterPassages('enc-old');

            const options = searchTopK.mock.calls[1][1] as TranscriptSearchRequest;
            expect(options.encounterIds).toEqual(['enc-old']);
            expect(contentOf(state)).toBeInstanceOf(PassagesView);
        });

        it('shows the empty notice when the narrowed search finds nothing', async () => {
            const { state, searchTopK } = makeState();
            await state.load('patient-1');
            await state.ask('their sister');
            searchTopK.mockResolvedValueOnce(new TranscriptSearchResult([], 0, 0));

            await state.showEncounterPassages('enc-old');

            expect((contentOf(state) as { noticeKind: string }).noticeKind).toBe(
                NoticeKind.Empty,
            );
        });

        it('shows the failure notice when the narrowed search throws', async () => {
            const { state, searchTopK } = makeState();
            await state.load('patient-1');
            await state.ask('their sister');
            searchTopK.mockRejectedValueOnce(new Error('narrow search failed'));

            await state.showEncounterPassages('enc-old');

            expect((contentOf(state) as { noticeKind: string }).noticeKind).toBe(
                NoticeKind.Failure,
            );
        });
    });

    describe('view transitions', () => {
        it('restores the last passage answer from the evolution view', async () => {
            const { state } = makeState();
            await state.load('patient-1');
            await state.ask('their sister');

            state.showPassages();

            expect(contentOf(state)).toBeInstanceOf(PassagesView);
        });

        it('returns to the ask view without any previous passage answer', async () => {
            const { state } = makeState();
            await state.load('patient-1');

            state.showPassages();

            expect(contentOf(state)).toBeInstanceOf(AskView);
        });

        it('returns to the ask view with backToAsk', async () => {
            const { state } = makeState();
            await state.load('patient-1');
            await state.ask('their sister');

            state.backToAsk();

            expect(contentOf(state)).toBeInstanceOf(AskView);
        });

        it('does nothing on backToAsk before the subject is loaded', () => {
            const { state } = makeState();

            state.backToAsk();

            expect(state.view$.get()).toBeInstanceOf(LoadingScreen);
        });

        it('toggles the expanded passage flag', () => {
            const { state } = makeState();

            state.togglePassages();
            expect(state.isPassagesExpanded$.get()).toBe(true);

            state.togglePassages();
            expect(state.isPassagesExpanded$.get()).toBe(false);
        });

        it('updates the question field', () => {
            const { state } = makeState();

            state.setQuestion('sleep');

            expect(state.question$.get()).toBe('sleep');
        });

        it('opens the encounter at the passage start time', () => {
            const { state, appRouter } = makeState();

            state.openEncounterAt('enc-old', 134_000);

            expect(appRouter.open).toHaveBeenCalledWith(RoutePath.ENCOUNTER, {
                encounterUuid: 'enc-old',
                focusStartMs: 134_000,
            });
        });
    });

    describe('goBack', () => {
        it('leaves the route before the subject is loaded', () => {
            const { state, appRouter } = makeState();

            state.goBack();

            expect(appRouter.back).toHaveBeenCalledTimes(1);
        });

        it('leaves the route from the ask screen', async () => {
            const { state, appRouter } = makeState();
            await state.load('patient-1');

            state.goBack();

            expect(appRouter.back).toHaveBeenCalledTimes(1);
        });

        it('returns to the ask screen from the passage answer', async () => {
            const { state } = makeState();
            await state.load('patient-1');
            await state.ask('their sister');

            state.goBack();

            expect(contentOf(state)).toBeInstanceOf(AskView);
        });

        it('returns to the passage answer from the evolution view', async () => {
            const { state } = makeState();
            await state.load('patient-1');
            await state.ask('their sister');
            await state.openEvolution();

            state.goBack();

            expect(contentOf(state)).toBeInstanceOf(PassagesView);
        });

        it('returns to the ask screen from the nothing-found notice', async () => {
            const { state } = makeState({ topKResult: new TranscriptSearchResult([], 0, 0) });
            await state.load('patient-1');
            await state.ask('unknown theme');

            state.goBack();

            expect(contentOf(state)).toBeInstanceOf(AskView);
        });

        it('returns to the passage answer from the single encounter notice', async () => {
            const { state } = makeState({ encounters: [ENCOUNTER_SINGLE] });
            await state.load('patient-1');
            await state.ask('their sister');
            await state.openEvolution();

            state.goBack();

            expect(contentOf(state)).toBeInstanceOf(PassagesView);
        });

        it('leaves the route from the failure notice', async () => {
            const { state, appRouter } = makeState({ topKError: new Error('search failed') });
            await state.load('patient-1');
            await state.ask('their sister');

            state.goBack();

            expect(appRouter.back).toHaveBeenCalledTimes(1);
        });
    });

    describe('retry and dispose', () => {
        it('reloads the loaded subject on retry', async () => {
            const { state, prepare } = makeState();
            await state.load('patient-1');

            await state.retry();

            expect(prepare).toHaveBeenCalledTimes(2);
            expect(contentOf(state)).toBeInstanceOf(AskView);
        });

        it('ignores retry before the subject is loaded', async () => {
            const { state, prepare } = makeState();

            await state.retry();

            expect(prepare).not.toHaveBeenCalled();
        });

        it('releases the embedding model reservation on dispose', async () => {
            const { state, releaseModel } = makeState();

            await state.dispose();

            expect(releaseModel).toHaveBeenCalledTimes(1);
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
