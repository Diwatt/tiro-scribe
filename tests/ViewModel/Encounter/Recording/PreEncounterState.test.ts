jest.mock('@/Core/Container', () => ({
    Container: {
        register: jest.fn(),
        get: jest.fn(() => undefined),
    },
}));
jest.mock('expo-battery', () => ({
    BatteryState: { UNKNOWN: 0, UNPLUGGED: 1, CHARGING: 2, FULL: 3 },
    addBatteryStateListener: jest.fn(),
}));
jest.mock('expo-network', () => ({
    getNetworkStateAsync: jest.fn(async () => ({ isConnected: true, isInternetReachable: true })),
}));
jest.mock('expo-intent-launcher', () => ({
    ActivityAction: { WIRELESS_SETTINGS: 'android.settings.WIRELESS_SETTINGS' },
    openSettings: jest.fn(async () => {}),
}));

import { observable } from '@legendapp/state';
import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import type { AppLogger } from '@/Core/AppLogger';
import type { AppRouter } from '@/Core/AppRouter';
import { RoutePath } from '@/Navigation';
import { Encounter, EncounterSummary } from '@/Entity';
import { Localization } from '@/Localization';
import { DeviceState, PowerReading, ThermalReading, ThermalStatus } from '@/Pipeline';
import type { SystemDeviceStateReader } from '@/Pipeline';
import type { EncounterRepository } from '@/Repository/EncounterRepository';
import { HomeFormatter } from '@/ViewModel/Home/HomeFormatter';
import { PatientPreviewView } from '@/ViewModel/Patient/Value/PatientPreviewView';
import { SettingsFormatter } from '@/ViewModel/Settings/SettingsFormatter';
import type { DiskSpaceAvailability } from '@/ViewModel/Device/DiskSpaceAvailability';
import type { PatientListState } from '@/ViewModel/Patient/List/PatientListState';
import { PreEncounterPresenter } from '@/ViewModel/Encounter/Recording/PreEncounterPresenter';
import { PreEncounterState } from '@/ViewModel/Encounter/Recording/PreEncounterState';
import { DeviceCheckCollection } from '@/ViewModel/Encounter/Recording/Value/DeviceCheckCollection';

dayjs.extend(utc);

const localization = new Localization();
const ll = localization.getLL();
const display = new HomeFormatter(localization, new SettingsFormatter(localization));
const makeLogger = (): AppLogger =>
    ({ debug: jest.fn(), error: jest.fn(), info: jest.fn(), warn: jest.fn() }) as unknown as AppLogger;

const PATIENT_A = new PatientPreviewView('patient-a', 'Subject 1', '1', '6 days ago', '2 encounters');
const PATIENT_B = new PatientPreviewView('patient-b', 'Subject 2', '2', '2 months ago', '1 encounter');

const makeDeviceState = (batteryLevel: number | null): DeviceState =>
    new DeviceState(
        new ThermalReading(ThermalStatus.Nominal, null, false),
        new PowerReading(false, false, batteryLevel),
        false,
        null,
    );

const makeState = (options: {
    patients?: PatientPreviewView[];
    availableDiskBytes?: number | null;
    batteryLevel?: number | null;
    deviceReadError?: Error;
} = {}) => {
    const patients = observable<PatientPreviewView[]>(options.patients ?? [PATIENT_A, PATIENT_B]);
    const availableDiskBytes = observable<number | null>(
        options.availableDiskBytes === undefined ? 41 * 1024 ** 3 : options.availableDiskBytes,
    );
    const diskSpace: DiskSpaceAvailability = { getAvailableDiskBytes: () => availableDiskBytes.get() };
    const patientList = { patients$: patients, load: jest.fn().mockResolvedValue(undefined) };
    const appRouter = { back: jest.fn(), replace: jest.fn() };
    const encounterRepository = {
        findByPatient: jest.fn().mockResolvedValue([]),
        findEncounterSummary: jest.fn().mockResolvedValue(null),
    };
    const recordingReadiness = { isRecordingBlocked: jest.fn(() => false) };
    const deviceStateReader = {
        read: jest.fn().mockImplementation(async () => {
            if (options.deviceReadError !== undefined) {
                throw options.deviceReadError;
            }

            return makeDeviceState(options.batteryLevel === undefined ? 0.64 : options.batteryLevel);
        }),
    };
    const logger = makeLogger();
    const presenter = new PreEncounterPresenter(localization, display);
    const state = new PreEncounterState(
        appRouter as unknown as AppRouter,
        patientList as unknown as PatientListState,
        encounterRepository as unknown as EncounterRepository,
        new DeviceCheckCollection(
            recordingReadiness,
            diskSpace,
            deviceStateReader as unknown as SystemDeviceStateReader,
        ),
        presenter,
        logger,
    );

    return { state, patientList, appRouter, encounterRepository, recordingReadiness, diskSpace, deviceStateReader, logger };
};

describe('PreEncounterState.load', () => {
    it('resets the sheet, reloads the patients and lists the real battery and storage checks', async () => {
        const { state, patientList } = makeState();
        state.setMode(true);
        state.setQuery('xyz');

        await state.load();

        expect(patientList.load).toHaveBeenCalledTimes(1);
        expect(state.isManual$.get()).toBe(false);
        expect(state.isSelectorOpen$.get()).toBe(false);
        expect(state.selectedPatientId$.get()).toBeNull();
        expect(state.lastSummary$.get()).toBeNull();
        expect(state.query$.get()).toBe('');
        expect(state.checks$.get()).toEqual([
            ll.preEncounter.battery({ percent: 64 }),
            display.getFreeSpace(41 * 1024 ** 3),
        ]);
    });

    it('skips the battery check when the battery level is unknown', async () => {
        const { state } = makeState({ batteryLevel: null });

        await state.load();

        expect(state.checks$.get()).toEqual([display.getFreeSpace(41 * 1024 ** 3)]);
    });

    it('skips the storage check when the free space is unknown', async () => {
        const { state } = makeState({ availableDiskBytes: null });

        await state.load();

        expect(state.checks$.get()).toEqual([ll.preEncounter.battery({ percent: 64 })]);
    });

    it('logs an unreadable battery and still lists the storage check', async () => {
        const { state, logger } = makeState({ deviceReadError: new Error('sensor down') });

        await state.load();

        expect(state.checks$.get()).toEqual([display.getFreeSpace(41 * 1024 ** 3)]);
        expect(logger.warn).toHaveBeenCalledWith('[PreEncounterState] battery check failed', { message: 'sensor down' });
    });

    it('logs a non-error battery reading failure as its string form', async () => {
        const { state, logger } = makeState({ deviceReadError: 'raw failure' as unknown as Error });

        await state.load();

        expect(logger.warn).toHaveBeenCalledWith('[PreEncounterState] battery check failed', {
            message: 'raw failure',
        });
    });
});

describe('PreEncounterState mode', () => {
    it('ignores the manual mode when no patient exists', () => {
        const { state } = makeState({ patients: [] });

        state.setMode(true);

        expect(state.isManual$.get()).toBe(false);
        expect(state.isSelectorOpen$.get()).toBe(false);
    });

    it('opens the selector when the manual mode is chosen without a selected patient', () => {
        const { state } = makeState();

        state.setMode(true);

        expect(state.isManual$.get()).toBe(true);
        expect(state.isSelectorOpen$.get()).toBe(true);
    });

    it('keeps the selector closed when the manual mode is chosen with a selected patient', async () => {
        const { state } = makeState();
        await state.selectPatient('patient-a');

        state.setMode(true);

        expect(state.isManual$.get()).toBe(true);
        expect(state.isSelectorOpen$.get()).toBe(false);
    });

    it('clears the selection, the last summary and the selector when switching back to automatic', async () => {
        const { state } = makeState();
        await state.selectPatient('patient-a');

        state.setMode(false);

        expect(state.isManual$.get()).toBe(false);
        expect(state.isSelectorOpen$.get()).toBe(false);
        expect(state.selectedPatientId$.get()).toBeNull();
        expect(state.lastSummary$.get()).toBeNull();
    });

    it('opens the selector when patients exist', () => {
        const { state } = makeState();

        state.openSelector();

        expect(state.isSelectorOpen$.get()).toBe(true);
    });

    it('keeps the selector closed when no patient exists', () => {
        const { state } = makeState({ patients: [] });

        state.openSelector();

        expect(state.isSelectorOpen$.get()).toBe(false);
    });

    it('closes the selector and keeps the manual mode when a patient is selected', async () => {
        const { state } = makeState();
        await state.selectPatient('patient-a');
        state.openSelector();

        state.closeSelector();

        expect(state.isSelectorOpen$.get()).toBe(false);
        expect(state.isManual$.get()).toBe(true);
    });

    it('closes the selector and falls back to automatic when no patient is selected', () => {
        const { state } = makeState();
        state.setMode(true);

        state.closeSelector();

        expect(state.isSelectorOpen$.get()).toBe(false);
        expect(state.isManual$.get()).toBe(false);
    });
});

describe('PreEncounterState.selectPatient', () => {
    it('selects the patient and reads the first paragraph of the newest complete summary', async () => {
        const { state, encounterRepository } = makeState();
        const older = new Encounter({ therapistId: 'therapist-1', uuid: 'older', createdAt: dayjs.utc('2026-01-01T10:00:00Z') });
        const newer = new Encounter({ therapistId: 'therapist-1', uuid: 'newer', createdAt: dayjs.utc('2026-02-01T10:00:00Z') });
        encounterRepository.findByPatient.mockResolvedValue([newer, older]);
        encounterRepository.findEncounterSummary
            .mockResolvedValueOnce(new EncounterSummary({ encounterId: 'newer', text: 'Partial', isComplete: false }))
            .mockResolvedValueOnce(
                new EncounterSummary({
                    encounterId: 'older',
                    text: 'First paragraph.\n\nSecond paragraph.',
                    isComplete: true,
                }),
            );

        await state.selectPatient('patient-a');

        expect(state.isManual$.get()).toBe(true);
        expect(state.selectedPatientId$.get()).toBe('patient-a');
        expect(state.isSelectorOpen$.get()).toBe(false);
        expect(encounterRepository.findByPatient).toHaveBeenCalledWith('patient-a');
        expect(encounterRepository.findEncounterSummary).toHaveBeenCalledWith('newer');
        expect(encounterRepository.findEncounterSummary).toHaveBeenCalledWith('older');
        expect(state.lastSummary$.get()).toBe('First paragraph.');
    });

    it('clears the last summary when no complete summary exists', async () => {
        const { state, encounterRepository } = makeState();
        encounterRepository.findByPatient.mockResolvedValue([new Encounter({ therapistId: 'therapist-1', uuid: 'enc-1' })]);
        encounterRepository.findEncounterSummary.mockResolvedValue(
            new EncounterSummary({ encounterId: 'enc-1', text: '   ', isComplete: true }),
        );

        await state.selectPatient('patient-a');

        expect(state.lastSummary$.get()).toBeNull();
    });

    it('logs and clears the last summary when the repository fails', async () => {
        const { state, encounterRepository, logger } = makeState();
        encounterRepository.findByPatient.mockRejectedValue(new Error('locked'));

        await state.selectPatient('patient-a');

        expect(state.lastSummary$.get()).toBeNull();
        expect(logger.warn).toHaveBeenCalledWith('[PreEncounterState] last summary unreadable', {
            patientId: 'patient-a',
            message: 'locked',
        });
    });
});

describe('PreEncounterState search and selection', () => {
    it('returns every patient for a blank query', () => {
        const { state } = makeState();

        expect(state.view$.get().selector.patients).toEqual([PATIENT_A, PATIENT_B]);
    });

    it('filters the patients on the pseudonym, case-insensitive', () => {
        const { state } = makeState();

        state.setQuery('subject 2');

        expect(state.view$.get().selector.patients).toEqual([PATIENT_B]);
    });

    it('returns no patient when the query matches none', () => {
        const { state } = makeState();

        state.setQuery('unknown');

        expect(state.view$.get().selector.patients).toEqual([]);
    });

    it('returns the selected patient, or null when none is selected', async () => {
        const { state } = makeState();

        expect(state.view$.get().patient).toBeNull();

        await state.selectPatient('patient-b');

        expect(state.view$.get().patient).toEqual(PATIENT_B);
    });

    it('returns null when the selected id is no longer in the list', async () => {
        const { state, patientList } = makeState();
        await state.selectPatient('patient-a');
        patientList.patients$.set([PATIENT_B]);

        expect(state.view$.get().patient).toBeNull();
    });

    it('publishes the manual flag, the last summary, the checks and the selector in the view', async () => {
        const { state } = makeState();
        await state.load();
        await state.selectPatient('patient-a');

        const view = state.view$.get();

        expect(view.isManual).toBe(true);
        expect(view.hasPatients).toBe(true);
        expect(view.patient).toEqual(PATIENT_A);
        expect(view.lastSummary).toBeNull();
        expect(view.checks).toEqual(state.checks$.get());
        expect(view.selector.isOpen).toBe(false);
    });
});

describe('PreEncounterState.start', () => {
    it('replaces to the recording route in automatic mode', () => {
        const { state, appRouter } = makeState();

        state.start();

        expect(appRouter.replace).toHaveBeenCalledWith(RoutePath.RECORDING, {
            autoStart: true,
            patientId: null,
        });
    });

    it('replaces to the recording route with the chosen patient id', async () => {
        const { state, appRouter } = makeState();
        await state.selectPatient('patient-b');

        state.start();

        expect(appRouter.replace).toHaveBeenCalledWith(RoutePath.RECORDING, {
            autoStart: true,
            patientId: 'patient-b',
        });
    });

    it('passes the chosen patient id as is to the router', async () => {
        const { state, appRouter, patientList } = makeState();
        patientList.patients$.set([new PatientPreviewView('patient/1', 'Subject 1', '1', '', '')]);
        await state.selectPatient('patient/1');

        state.start();

        expect(appRouter.replace).toHaveBeenCalledWith(RoutePath.RECORDING, {
            autoStart: true,
            patientId: 'patient/1',
        });
    });

    it('omits the patient id when the selected patient disappeared', async () => {
        const { state, appRouter, patientList } = makeState();
        await state.selectPatient('patient-a');
        patientList.patients$.set([]);

        state.start();

        expect(appRouter.replace).toHaveBeenCalledWith(RoutePath.RECORDING, {
            autoStart: true,
            patientId: null,
        });
    });

    it('stays on the sheet while the models are not installed', () => {
        const { state, appRouter, recordingReadiness } = makeState();
        recordingReadiness.isRecordingBlocked.mockReturnValue(true);

        state.start();

        expect(appRouter.replace).not.toHaveBeenCalled();
    });

    it('closes the sheet through the router', () => {
        const { state, appRouter } = makeState();

        state.goBack();

        expect(appRouter.back).toHaveBeenCalledTimes(1);
    });
});
