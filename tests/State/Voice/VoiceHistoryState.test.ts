jest.mock('@/Core/Container', () => ({
    Container: {
        register: jest.fn(),
        get: jest.fn(() => undefined),
    },
}));

import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import type { AppLogger } from '@/Core/AppLogger';
import { Encounter, Patient } from '@/Entity';
import { Localization } from '@/Localization';
import {
    HabitStatus,
    ProsodyMeasure,
    ProsodyMeasureKind,
    VoiceHistory,
    VoiceHistorySeries,
    type VoiceHistoryLoader,
} from '@/Pipeline';
import type { EncounterRepository } from '@/Repository/EncounterRepository';
import type { PatientRepository } from '@/Repository/PatientRepository';
import { EncounterScreenFormatter } from '@/ViewData/Encounter/EncounterScreenFormatter';
import { TurnTimingResolver } from '@/ViewData/Encounter/TurnTimingResolver';
import { PatientFormatter } from '@/ViewData/Patient/PatientFormatter';
import { VoiceHistoryFormatter } from '@/ViewData/Voice/VoiceHistoryFormatter';
import { VoiceHistoryState } from '@/State/Voice/VoiceHistoryState';

dayjs.extend(utc);

const localization = new Localization();
const patientFormatter = new PatientFormatter(
    localization,
    new EncounterScreenFormatter(localization, new TurnTimingResolver()),
);
const voiceHistoryFormatter = new VoiceHistoryFormatter(localization);

const makeLogger = (): AppLogger =>
    ({ debug: jest.fn(), error: jest.fn(), info: jest.fn(), warn: jest.fn() }) as unknown as AppLogger;

const ENCOUNTER_NEW = new Encounter({ therapistId: 'therapist-1',
    uuid: 'enc-new',
    patientId: 'patient-b',
    createdAt: dayjs.utc('2026-03-01T10:00:00Z'),
    totalDuration: 1_800_000,
});
const ENCOUNTER_OLD = new Encounter({ therapistId: 'therapist-1',
    uuid: 'enc-old',
    patientId: 'patient-b',
    createdAt: dayjs.utc('2026-01-01T10:00:00Z'),
    totalDuration: 1_800_000,
});

const HISTORY = new VoiceHistory(
    new Map([[ProsodyMeasureKind.MedianPitch, new VoiceHistorySeries(ProsodyMeasureKind.MedianPitch, [], null)]]),
    new HabitStatus(1, 30, true),
    'enc-new',
);

const makeState = (options: {
    patients?: Patient[];
    encounters?: Encounter[];
    history?: VoiceHistory;
} = {}) => {
    const logger = makeLogger();
    const patientRepository = {
        findAllInCreationOrder: jest
            .fn()
            .mockResolvedValue(
                options.patients ?? [
                    new Patient({ uuid: 'patient-a', displayRank: 1 }),
                    new Patient({ uuid: 'patient-b', displayRank: 2 }),
                ],
            ),
    };
    const encounterRepository = {
        findByPatient: jest.fn().mockResolvedValue(options.encounters ?? [ENCOUNTER_NEW, ENCOUNTER_OLD]),
    };
    const voiceHistoryLoader = {
        load: jest.fn().mockResolvedValue(options.history ?? HISTORY),
    };
    const state = new VoiceHistoryState(
        logger,
        patientRepository as unknown as PatientRepository,
        encounterRepository as unknown as EncounterRepository,
        voiceHistoryLoader as unknown as VoiceHistoryLoader,
        patientFormatter,
        voiceHistoryFormatter,
    );

    return { state, logger, patientRepository, encounterRepository, voiceHistoryLoader };
};

describe('VoiceHistoryState', () => {
    it('starts on the loading snapshot with the median pitch selected', () => {
        const { state } = makeState();

        expect(state.snapshot$.get().isLoading).toBe(true);
        expect(state.selectedKind$.get()).toBe(ProsodyMeasureKind.MedianPitch);
    });

    it('loads the patient pseudonym and the voice history of the newest encounter by default', async () => {
        const { state, voiceHistoryLoader } = makeState();

        await state.load('patient-b');

        const snapshot = state.snapshot$.get();
        expect(snapshot.isLoading).toBe(false);
        expect(snapshot.error).toBeNull();
        expect(snapshot.view?.title).toBe(patientFormatter.getPseudonymOf(2));
        expect(snapshot.view?.measures.map((measure) => measure.kind)).toEqual([ProsodyMeasureKind.MedianPitch]);
        expect(voiceHistoryLoader.load).toHaveBeenCalledWith(
            ENCOUNTER_NEW,
            ProsodyMeasure.HABIT_MONITORED_MEASURES,
        );
    });

    it('anchors the history on the requested encounter when one is given', async () => {
        const { state, voiceHistoryLoader } = makeState();

        await state.load('patient-b', 'enc-old');

        expect(voiceHistoryLoader.load).toHaveBeenCalledWith(
            ENCOUNTER_OLD,
            ProsodyMeasure.HABIT_MONITORED_MEASURES,
        );
    });

    it('falls back to the newest encounter when the requested one is unknown', async () => {
        const { state, voiceHistoryLoader } = makeState();

        await state.load('patient-b', 'enc-missing');

        expect(voiceHistoryLoader.load).toHaveBeenCalledWith(
            ENCOUNTER_NEW,
            ProsodyMeasure.HABIT_MONITORED_MEASURES,
        );
    });

    it('shows the empty state when the patient has no encounter', async () => {
        const { state, voiceHistoryLoader } = makeState({ encounters: [] });

        await state.load('patient-b');

        const snapshot = state.snapshot$.get();
        expect(snapshot.error).toBeNull();
        expect(snapshot.view?.subtitle).toBe(localization.getLL().voiceHistory.noSessions());
        expect(snapshot.view?.measures).toEqual([]);
        expect(voiceHistoryLoader.load).not.toHaveBeenCalled();
    });

    it('reports an unknown patient as a failed snapshot', async () => {
        const { state, logger } = makeState();

        await state.load('patient-unknown');

        const snapshot = state.snapshot$.get();
        expect(snapshot.isLoading).toBe(false);
        expect(snapshot.view).toBeNull();
        expect(snapshot.error).toBe('Patient not found: patient-unknown');
        expect(logger.error).toHaveBeenCalledWith('[VoiceHistoryState] load failed', {
            patientUuid: 'patient-unknown',
            message: 'Patient not found: patient-unknown',
        });
    });

    it('reports a history failure as a failed snapshot', async () => {
        const { state, voiceHistoryLoader } = makeState();
        voiceHistoryLoader.load.mockRejectedValueOnce(new Error('history failed'));

        await state.load('patient-b');

        const snapshot = state.snapshot$.get();
        expect(snapshot.isLoading).toBe(false);
        expect(snapshot.view).toBeNull();
        expect(snapshot.error).toBe('history failed');
    });

    it('changes the selected measure', () => {
        const { state } = makeState();

        state.select(ProsodyMeasureKind.LongPauses);

        expect(state.selectedKind$.get()).toBe(ProsodyMeasureKind.LongPauses);
    });
});
