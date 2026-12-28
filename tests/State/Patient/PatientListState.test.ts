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
import type { EncounterRepository, PatientRepository, QueueItemRepository } from '@/Repository';
import { EncounterScreenFormatter } from '@/ViewData/Encounter/EncounterScreenFormatter';
import { TurnTimingResolver } from '@/ViewData/Encounter/TurnTimingResolver';
import { PatientFormatter } from '@/ViewData/Patient/PatientFormatter';
import { PatientStatus } from '@/ViewData/Patient/PatientStatus';
import { PatientListState } from '@/State/Patient/PatientListState';

dayjs.extend(utc);

const localization = new Localization();
const display = new PatientFormatter(localization, new EncounterScreenFormatter(localization, new TurnTimingResolver()));

const makeLogger = (): AppLogger =>
    ({ debug: jest.fn(), error: jest.fn(), info: jest.fn(), warn: jest.fn() }) as unknown as AppLogger;

const PATIENT_A = new Patient({ uuid: 'patient-a', createdAt: dayjs.utc('2026-01-01T10:00:00Z') });
const PATIENT_B = new Patient({ uuid: 'patient-b', createdAt: dayjs.utc('2026-02-01T10:00:00Z') });
const PATIENT_C = new Patient({ uuid: 'patient-c', createdAt: dayjs.utc('2026-02-15T10:00:00Z') });

const makeEncounter = (uuid: string, patientId: string | null, createdAt: string): Encounter =>
    new Encounter({ therapistId: 'therapist-1', uuid, patientId, createdAt: dayjs.utc(createdAt) });

const ENCOUNTERS_NEWEST_FIRST = [
    makeEncounter('enc-b', 'patient-b', '2026-03-10T10:00:00Z'),
    makeEncounter('enc-a-new', 'patient-a', '2026-03-01T10:00:00Z'),
    makeEncounter('enc-a-old', 'patient-a', '2026-01-01T10:00:00Z'),
];

const makeState = (
    unfinishedEncounterIds: string[] = [],
    patients = [PATIENT_A, PATIENT_B, PATIENT_C],
    encounters = ENCOUNTERS_NEWEST_FIRST,
) => {
    const logger = makeLogger();
    const patientRepository = { findAllInCreationOrder: jest.fn().mockResolvedValue(patients) };
    const state = new PatientListState(
        patientRepository as unknown as PatientRepository,
        { findAttachedToPatient: jest.fn().mockResolvedValue(encounters) } as unknown as EncounterRepository,
        {
            findEncounterIdsWithUnfinishedWork: jest.fn().mockResolvedValue(unfinishedEncounterIds),
        } as unknown as QueueItemRepository,
        display,
        logger,
    );

    return { state, logger, patientRepository };
};

describe('PatientListState.load', () => {
    it('lists the patients by last encounter, keeping their creation rank as pseudonym', async () => {
        const { state } = makeState();

        await state.load();

        const patients = state.patients.get();
        expect(patients.map((patient) => patient.id)).toEqual(['patient-b', 'patient-a', 'patient-c']);
        expect(patients.map((patient) => patient.name)).toEqual([
            display.getPseudonymOf(2),
            display.getPseudonymOf(1),
            display.getPseudonymOf(3),
        ]);
        expect(patients[1].meta).toBe(display.getNbEncountersLabelOf(2));
        expect(patients[2].lastSeen).toBe('');
    });

    it('marks an unconfirmed single-encounter patient as a new voice to confirm', async () => {
        const provisional = new Patient({
            uuid: 'patient-provisional',
            createdAt: dayjs.utc('2026-03-12T10:00:00Z'),
            isConfirmed: false,
        });
        const provisionalEncounter = makeEncounter(
            'enc-provisional',
            'patient-provisional',
            '2026-03-12T10:00:00Z',
        );
        const { state } = makeState([], [PATIENT_A, provisional], [provisionalEncounter]);

        await state.load();

        const summary = state.patients.get().find((patient) => patient.id === 'patient-provisional');
        expect(summary?.status).toBe(PatientStatus.NewVoice);
        expect(summary?.statusLabel).toBe(localization.getLL().patientList.newVoice());
    });

    it('keeps the pseudonym of a persisted display rank after another patient is removed later', async () => {
        const ranked = [
            new Patient({ uuid: 'patient-a', createdAt: dayjs.utc('2026-01-01T10:00:00Z'), displayRank: 1 }),
            new Patient({ uuid: 'patient-b', createdAt: dayjs.utc('2026-02-01T10:00:00Z'), displayRank: 3 }),
        ];
        const { state } = makeState([], ranked);

        await state.load();

        const second = state.patients.get().find((patient) => patient.id === 'patient-b');
        expect(second?.name).toBe(display.getPseudonymOf(3));
    });

    it('marks a patient with unfinished encounter work as analysing', async () => {
        const { state } = makeState(['enc-a-new']);

        await state.load();

        const patientA = state.patients.get().find((patient) => patient.id === 'patient-a');
        expect(patientA?.status).toBe(PatientStatus.Analysing);
    });

    it('logs a failed load and keeps the previous list', async () => {
        const { state, logger, patientRepository } = makeState();
        patientRepository.findAllInCreationOrder.mockRejectedValue(new Error('locked'));

        await state.load();

        expect(state.patients.get()).toEqual([]);
        expect(logger.error).toHaveBeenCalledWith('[PatientListState] load failed', { message: 'locked' });
    });
});

describe('PatientListState.getVisiblePatients', () => {
    it('returns every patient for a blank query', async () => {
        const { state } = makeState();
        await state.load();
        state.query.set('   ');

        expect(state.getVisiblePatients()).toHaveLength(3);
    });

    it('filters on the pseudonym, case-insensitive', async () => {
        const { state } = makeState();
        await state.load();
        state.query.set(display.getPseudonymOf(3).toUpperCase());

        expect(state.getVisiblePatients().map((patient) => patient.id)).toEqual(['patient-c']);
    });
});
