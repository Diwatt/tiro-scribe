jest.mock('@/Core/Container', () => ({
    Container: {
        register: jest.fn(),
        get: jest.fn(() => undefined),
    },
}));

import type { AppLogger } from '@/Core/AppLogger';
import type { AppRouter } from '@/Core/AppRouter';
import { NamedPatient } from '@/Entity';
import { Localization } from '@/Localization';
import { RoutePath } from '@/Navigation';
import {
    HabitStatus,
    ProsodyMeasureKind,
    VoiceHistory,
    VoiceHistorySeries,
} from '@/Pipeline';
import { EncounterHeadingFormatter } from '@/ViewModel/Wording/EncounterHeadingFormatter';
import { PatientFormatter } from '@/ViewModel/Wording/PatientFormatter';
import { VoiceHistoryPresenter } from '@/ViewModel/Voice/History/VoiceHistoryPresenter';
import { ScreenLoadVerdict } from '@/ViewModel/ScreenLoad/ScreenLoadVerdict';
import { VoiceHistoryScreenLoader } from '@/ViewModel/Voice/History/VoiceHistoryScreenLoader';
import { VoiceHistoryState } from '@/ViewModel/Voice/History/VoiceHistoryState';
import { LoadedVoiceHistory } from '@/ViewModel/Voice/History/Value/LoadedVoiceHistory';

const localization = new Localization();
const patientFormatter = new PatientFormatter(localization, new EncounterHeadingFormatter(localization));
const presenter = new VoiceHistoryPresenter(localization, patientFormatter);

const makeLogger = (): AppLogger =>
    ({ debug: jest.fn(), error: jest.fn(), info: jest.fn(), warn: jest.fn() }) as unknown as AppLogger;

const SUBJECT = new NamedPatient('patient-b', 'Marc');
const HISTORY = new VoiceHistory(
    new Map([[ProsodyMeasureKind.MedianPitch, new VoiceHistorySeries(ProsodyMeasureKind.MedianPitch, [], null)]]),
    new HabitStatus(1, 30, true),
    'enc-new',
);

const makeState = (options: { loaded?: LoadedVoiceHistory } = {}) => {
    const logger = makeLogger();
    const appRouter = { back: jest.fn(), open: jest.fn() } as unknown as AppRouter;
    const loader = {
        load: jest.fn().mockResolvedValue(options.loaded ?? new LoadedVoiceHistory(SUBJECT, HISTORY)),
    };
    const state = new VoiceHistoryState(
        logger,
        appRouter,
        loader as unknown as VoiceHistoryScreenLoader,
        presenter,
    );

    return { state, logger, appRouter, loader };
};

describe('VoiceHistoryState', () => {
    it('starts on the loading state with the median pitch selected', () => {
        const { state } = makeState();

        expect(state.view$.get().verdict).toBe(ScreenLoadVerdict.Loading);
        expect(state.selectedKind$.get()).toBe(ProsodyMeasureKind.MedianPitch);
    });

    it('publishes the ready view built from the loaded facts', async () => {
        const { state, loader } = makeState();

        await state.load('patient-b');

        const load = state.view$.get();
        expect(load.verdict).toBe(ScreenLoadVerdict.Ready);
        if (load.verdict === ScreenLoadVerdict.Ready) {
            expect(load.view.title).toBe('Marc');
            expect(load.view.measures.map((measure) => measure.kind)).toEqual([ProsodyMeasureKind.MedianPitch]);
        }
        expect(loader.load).toHaveBeenCalledWith('patient-b', undefined);
    });

    it('forwards the reference encounter to the loader', async () => {
        const { state, loader } = makeState();

        await state.load('patient-b', 'enc-old');

        expect(loader.load).toHaveBeenCalledWith('patient-b', 'enc-old');
    });

    it('logs the failure and publishes the translated failure message', async () => {
        const { state, logger, loader } = makeState();
        loader.load.mockRejectedValueOnce(new Error('history failed'));

        await state.load('patient-b');

        const load = state.view$.get();
        expect(load.verdict).toBe(ScreenLoadVerdict.Failed);
        if (load.verdict === ScreenLoadVerdict.Failed) {
            expect(load.message).toBe(localization.getLL().voiceHistory.loadFailed());
        }
        expect(logger.error).toHaveBeenCalledWith('[VoiceHistoryState] load failed', {
            patientUuid: 'patient-b',
            message: 'history failed',
        });
    });

    it('retries the last patient and reference encounter', async () => {
        const { state, loader } = makeState();
        await state.load('patient-b', 'enc-old');
        loader.load.mockClear();

        await state.retry();

        expect(loader.load).toHaveBeenCalledWith('patient-b', 'enc-old');
    });

    it('does nothing when retrying before any load', async () => {
        const { state, loader } = makeState();

        await state.retry();

        expect(loader.load).not.toHaveBeenCalled();
    });

    it('changes the selected measure', () => {
        const { state } = makeState();

        state.select(ProsodyMeasureKind.LongPauses);

        expect(state.selectedKind$.get()).toBe(ProsodyMeasureKind.LongPauses);
    });

    it('opens the tapped encounter through the encounter route', () => {
        const { state, appRouter } = makeState();

        state.openEncounter('enc-1');

        expect(appRouter.open).toHaveBeenCalledWith(RoutePath.ENCOUNTER, { encounterUuid: 'enc-1' });
    });

    it('goes back through the router', () => {
        const { state, appRouter } = makeState();

        state.goBack();

        expect(appRouter.back).toHaveBeenCalled();
    });
});
