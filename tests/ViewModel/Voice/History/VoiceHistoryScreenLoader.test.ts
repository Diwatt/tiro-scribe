jest.mock('@/Core/Container', () => ({
    Container: {
        register: jest.fn(),
        get: jest.fn(() => undefined),
    },
}));

import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import { Encounter, EncounterPatientVerdict, NamedPatient, Patient } from '@/Entity';
import { PatientNotFoundException } from '@/Exception';
import { HabitStatus, ProsodyMeasure, ProsodyMeasureKind, VoiceHistory, VoiceHistorySeries } from '@/Pipeline';
import type { EncounterRepository } from '@/Repository/EncounterRepository';
import type { PatientRepository } from '@/Repository/PatientRepository';
import type { VoiceHistoryLoader } from '@/Pipeline';
import { PatientIdentityReader } from '@/Service/PatientIdentityReader';
import { VoiceHistoryScreenLoader } from '@/ViewModel/Voice/History/VoiceHistoryScreenLoader';

dayjs.extend(utc);

const ENCOUNTER_NEW = new Encounter({
    therapistId: 'therapist-1',
    uuid: 'enc-new',
    patientId: 'patient-b',
    createdAt: dayjs.utc('2026-03-01T10:00:00Z'),
    totalDuration: 1_800_000,
});
const ENCOUNTER_OLD = new Encounter({
    therapistId: 'therapist-1',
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

const makeLoader = (options: { patients?: Patient[]; encounters?: Encounter[]; history?: VoiceHistory } = {}) => {
    const patients = options.patients ?? [new Patient({ uuid: 'patient-b', displayRank: 2 })];
    const patientRepository = {
        findOne: jest.fn((query: { uuid: string }) => {
            const patient = patients.find((candidate) => candidate.getUuid() === query.uuid) ?? null;

            return Promise.resolve(patient);
        }),
        getCreationRank: jest.fn().mockResolvedValue(2),
    };
    const encounterRepository = {
        findByPatient: jest.fn().mockResolvedValue(options.encounters ?? [ENCOUNTER_NEW, ENCOUNTER_OLD]),
    };
    const voiceHistoryLoader = {
        load: jest.fn().mockResolvedValue(options.history ?? HISTORY),
    };
    const loader = new VoiceHistoryScreenLoader(
        patientRepository as unknown as PatientRepository,
        encounterRepository as unknown as EncounterRepository,
        voiceHistoryLoader as unknown as VoiceHistoryLoader,
        new PatientIdentityReader(patientRepository as unknown as PatientRepository),
    );

    return { loader, patientRepository, encounterRepository, voiceHistoryLoader };
};

describe('VoiceHistoryScreenLoader', () => {
    it('reads the subject and the history anchored on the newest encounter by default', async () => {
        const { loader, voiceHistoryLoader } = makeLoader();

        const loaded = await loader.load('patient-b');

        expect(loaded.subject?.verdict).toBe(EncounterPatientVerdict.Numbered);
        expect(loaded.history).toBe(HISTORY);
        expect(voiceHistoryLoader.load).toHaveBeenCalledWith(
            ENCOUNTER_NEW,
            ProsodyMeasure.HABIT_MONITORED_MEASURES,
        );
    });

    it('reads the memorable label the therapist gave the patient', async () => {
        const { loader } = makeLoader({ patients: [new Patient({ uuid: 'patient-b', memorableLabel: 'Marc' })] });

        const loaded = await loader.load('patient-b');

        expect(loaded.subject).toEqual(new NamedPatient('patient-b', 'Marc'));
    });

    it('anchors the history on the requested encounter when one is given', async () => {
        const { loader, voiceHistoryLoader } = makeLoader();

        await loader.load('patient-b', 'enc-old');

        expect(voiceHistoryLoader.load).toHaveBeenCalledWith(
            ENCOUNTER_OLD,
            ProsodyMeasure.HABIT_MONITORED_MEASURES,
        );
    });

    it('falls back to the newest encounter when the requested one is unknown', async () => {
        const { loader, voiceHistoryLoader } = makeLoader();

        await loader.load('patient-b', 'enc-missing');

        expect(voiceHistoryLoader.load).toHaveBeenCalledWith(
            ENCOUNTER_NEW,
            ProsodyMeasure.HABIT_MONITORED_MEASURES,
        );
    });

    it('returns an empty history when the patient has no encounter', async () => {
        const { loader, voiceHistoryLoader } = makeLoader({ encounters: [] });

        const loaded = await loader.load('patient-b');

        expect(loaded.history.series.size).toBe(0);
        expect(loaded.history.habitStatus.hasHabit()).toBe(false);
        expect(voiceHistoryLoader.load).not.toHaveBeenCalled();
    });

    it('rejects an unknown patient with PatientNotFoundException', async () => {
        const { loader } = makeLoader();

        await expect(loader.load('patient-unknown')).rejects.toThrow(PatientNotFoundException);
    });
});
