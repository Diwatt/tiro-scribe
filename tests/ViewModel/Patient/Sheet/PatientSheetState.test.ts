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
import { Encounter, NumberedPatient } from '@/Entity';
import { Localization } from '@/Localization';
import { RoutePath } from '@/Navigation';
import type { Clock } from '@/Pipeline';
import { EncounterHeadingFormatter } from '@/ViewModel/Wording/EncounterHeadingFormatter';
import { PatientFormatter } from '@/ViewModel/Wording/PatientFormatter';
import { ScreenLoadVerdict } from '@/ViewModel/ScreenLoad/ScreenLoadVerdict';
import { PatientSheetLoader } from '@/ViewModel/Patient/Sheet/PatientSheetLoader';
import { PatientSheetPresenter } from '@/ViewModel/Patient/Sheet/PatientSheetPresenter';
import { PatientSheetState } from '@/ViewModel/Patient/Sheet/PatientSheetState';
import { LoadedPatientEncounter } from '@/ViewModel/Patient/Sheet/Value/LoadedPatientEncounter';
import { LoadedPatientSheet } from '@/ViewModel/Patient/Sheet/Value/LoadedPatientSheet';

dayjs.extend(utc);

const localization = new Localization();
const display = new PatientFormatter(localization, new EncounterHeadingFormatter(localization));
const NOW_MS = dayjs.utc('2026-03-04T10:00:00Z').valueOf();
const presenter = new PatientSheetPresenter(localization, display, { now: () => NOW_MS, sleep: jest.fn() } as unknown as Clock);

const makeLogger = (): AppLogger =>
    ({ debug: jest.fn(), error: jest.fn(), info: jest.fn(), warn: jest.fn() }) as unknown as AppLogger;

const NEWEST = new Encounter({
    therapistId: 'therapist-1',
    uuid: 'enc-new',
    patientId: 'patient-b',
    createdAt: dayjs.utc('2026-03-01T10:00:00Z'),
});
const OLDEST = new Encounter({
    therapistId: 'therapist-1',
    uuid: 'enc-old',
    patientId: 'patient-b',
    createdAt: dayjs.utc('2026-01-01T10:00:00Z'),
});

const loadedOf = (options: {
    encounters?: readonly LoadedPatientEncounter[];
    memorableLabel?: string | null;
} = {}): LoadedPatientSheet =>
    new LoadedPatientSheet(
        'patient-b',
        new NumberedPatient('patient-b', 2),
        true,
        options.memorableLabel ?? null,
        options.encounters ?? [
            new LoadedPatientEncounter(NEWEST, '', true),
            new LoadedPatientEncounter(OLDEST, 'Opening words', true),
        ],
        null,
    );

const makeState = (options: { loaded?: LoadedPatientSheet } = {}) => {
    const logger = makeLogger();
    const appRouter = { back: jest.fn(), open: jest.fn() };
    const loader = { load: jest.fn().mockResolvedValue(options.loaded ?? loadedOf()) };
    const state = new PatientSheetState(
        loader as unknown as PatientSheetLoader,
        presenter,
        logger,
        appRouter as unknown as AppRouter,
    );

    return { state, logger, appRouter, loader };
};

const viewOf = (state: PatientSheetState) => {
    const load = state.view$.get();
    if (load.verdict !== ScreenLoadVerdict.Ready) {
        throw new Error('The patient sheet is not ready');
    }

    return load.view;
};

describe('PatientSheetState.load', () => {
    it('starts on the loading state', () => {
        const { state } = makeState();

        expect(state.view$.get().verdict).toBe(ScreenLoadVerdict.Loading);
    });

    it('publishes the ready view built from the loaded facts', async () => {
        const { state, loader } = makeState();

        await state.load('patient-b');

        const view = viewOf(state);
        expect(view.identity.name).toBe(display.getPseudonym(2));
        expect(view.nbEncounters).toBe(2);
        expect(view.facts).toHaveLength(4);
        expect(view.last.id).toBe('enc-new');
        expect(view.previous.map((row) => row.id)).toEqual(['enc-old']);
        expect(loader.load).toHaveBeenCalledWith('patient-b');
    });

    it('goes back to loading when reloading another patient', async () => {
        const { state, loader } = makeState();
        await state.load('patient-b');
        let verdictDuringLoad = ScreenLoadVerdict.Ready;
        loader.load.mockImplementationOnce(() => {
            verdictDuringLoad = state.view$.get().verdict;

            return Promise.resolve(loadedOf());
        });

        await state.load('patient-a');

        expect(verdictDuringLoad).toBe(ScreenLoadVerdict.Loading);
    });

    it('logs the failure and publishes the translated failure message', async () => {
        const { state, logger, loader } = makeState();
        loader.load.mockRejectedValueOnce(new Error('Patient not found: patient-unknown'));

        await state.load('patient-unknown');

        const load = state.view$.get();
        expect(load.verdict).toBe(ScreenLoadVerdict.Failed);
        if (load.verdict === ScreenLoadVerdict.Failed) {
            expect(load.message).toBe(localization.getLL().patientSheet.loadFailed());
        }
        expect(logger.error).toHaveBeenCalledWith('[PatientSheetState] load failed', {
            patientUuid: 'patient-unknown',
            message: 'Patient not found: patient-unknown',
        });
    });

    it('retries the last loaded patient', async () => {
        const { state, loader } = makeState();
        await state.load('patient-b');
        loader.load.mockClear();

        await state.retry();

        expect(loader.load).toHaveBeenCalledWith('patient-b');
    });

    it('does nothing when retrying before any load', async () => {
        const { state, loader } = makeState();

        await state.retry();

        expect(loader.load).not.toHaveBeenCalled();
    });
});

describe('PatientSheetState navigation', () => {
    it('goes back on demand', () => {
        const { state, appRouter } = makeState();

        state.goBack();

        expect(appRouter.back).toHaveBeenCalledTimes(1);
    });

    it('opens the transcript of a readable last encounter', async () => {
        const { state, appRouter } = makeState();
        await state.load('patient-b');

        state.openLastEncounter();

        expect(appRouter.open).toHaveBeenCalledWith(RoutePath.ENCOUNTER, { encounterUuid: 'enc-new' });
    });

    it('opens the analysis follow-up of a last encounter not readable yet', async () => {
        const { state, appRouter } = makeState({
            loaded: loadedOf({
                encounters: [new LoadedPatientEncounter(NEWEST, '', false), new LoadedPatientEncounter(OLDEST, '', false)],
            }),
        });
        await state.load('patient-b');

        state.openLastEncounter();

        expect(appRouter.open).toHaveBeenCalledWith(RoutePath.ANALYSIS, { encounterUuid: 'enc-new' });
    });

    it('does nothing without a last encounter', async () => {
        const { state, appRouter } = makeState({ loaded: loadedOf({ encounters: [] }) });
        await state.load('patient-b');

        state.openLastEncounter();

        expect(appRouter.open).not.toHaveBeenCalled();
    });

    it('opens a readable earlier encounter on its transcript', async () => {
        const { state, appRouter } = makeState();
        await state.load('patient-b');

        state.openEncounter('enc-old');

        expect(appRouter.open).toHaveBeenCalledWith(RoutePath.ENCOUNTER, { encounterUuid: 'enc-old' });
    });

    it('opens an unreadable earlier encounter on its analysis follow-up', async () => {
        const { state, appRouter } = makeState({
            loaded: loadedOf({
                encounters: [new LoadedPatientEncounter(NEWEST, '', true), new LoadedPatientEncounter(OLDEST, '', false)],
            }),
        });
        await state.load('patient-b');

        state.openEncounter('enc-old');

        expect(appRouter.open).toHaveBeenCalledWith(RoutePath.ANALYSIS, { encounterUuid: 'enc-old' });
    });

    it('opens an unknown encounter on its transcript', async () => {
        const { state, appRouter } = makeState();
        await state.load('patient-b');

        state.openEncounter('enc-unknown');

        expect(appRouter.open).toHaveBeenCalledWith(RoutePath.ENCOUNTER, { encounterUuid: 'enc-unknown' });
    });

    it('opens the voice history of the loaded patient', async () => {
        const { state, appRouter } = makeState();
        await state.load('patient-b');

        state.openVoiceHistory();

        expect(appRouter.open).toHaveBeenCalledWith(RoutePath.VOICE_HISTORY, { patientUuid: 'patient-b' });
    });

    it('opens the subject search of the loaded patient', async () => {
        const { state, appRouter } = makeState();
        await state.load('patient-b');

        state.openSubjectSearch();

        expect(appRouter.open).toHaveBeenCalledWith(RoutePath.PATIENT_SEARCH, { patientUuid: 'patient-b' });
    });

    it('opens the naming screen of an unnamed last encounter', async () => {
        const { state, appRouter } = makeState();
        await state.load('patient-b');

        state.openName();

        expect(appRouter.open).toHaveBeenCalledWith(RoutePath.IDENTIFICATION, { encounterUuid: 'enc-new' });
    });

    it('opens no naming screen once the subject has a label', async () => {
        const { state, appRouter } = makeState({ loaded: loadedOf({ memorableLabel: 'Sujet Lotus' }) });
        await state.load('patient-b');

        state.openName();

        expect(appRouter.open).not.toHaveBeenCalled();
    });

    it('opens no naming screen without a last encounter', async () => {
        const { state, appRouter } = makeState({ loaded: loadedOf({ encounters: [] }) });
        await state.load('patient-b');

        state.openName();

        expect(appRouter.open).not.toHaveBeenCalled();
    });

    it('opens no encounter once the load failed', async () => {
        const { state, appRouter, loader } = makeState();
        loader.load.mockRejectedValueOnce(new Error('boom'));
        await state.load('patient-b');

        state.openLastEncounter();
        state.openEncounter('enc-old');

        expect(appRouter.open).toHaveBeenCalledTimes(1);
        expect(appRouter.open).toHaveBeenCalledWith(RoutePath.ENCOUNTER, { encounterUuid: 'enc-old' });
    });
});
