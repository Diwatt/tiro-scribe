jest.mock('@/Core/Container', () => ({
    Container: {
        register: jest.fn(),
        get: jest.fn(() => undefined),
    },
}));

import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import { Encounter, NamedSubject, NumberedSubject, Patient } from '@/Entity';
import { PatientRepository } from '@/Repository/PatientRepository';
import { PatientConfirmationReader } from '@/Service/PatientConfirmationReader';
import { PatientIdentityReader } from '@/Service/PatientIdentityReader';

dayjs.extend(utc);

const PROVISIONAL = new Patient({ uuid: 'patient-provisional', isConfirmed: false });
const CONFIRMED = new Patient({ uuid: 'patient-confirmed', isConfirmed: true, memorableLabel: 'The Wolf Man' });
const UNNAMED_CONFIRMED = new Patient({ uuid: 'patient-unnamed', isConfirmed: true, displayRank: 1 });

const makeEncounter = (patientId: string | null = PROVISIONAL.uuid, suggestedPatientId: string | null = null): Encounter =>
    new Encounter({ therapistId: 'therapist-1', uuid: 'enc-1', patientId, suggestedPatientId });

const makeReader = (
    options: { patientEncounters?: readonly Encounter[]; patients?: readonly Patient[] } = {},
) => {
    const encounterRepository = {
        findByPatient: jest.fn(async () => options.patientEncounters ?? []),
    };
    const patientsById = new Map((options.patients ?? [CONFIRMED, UNNAMED_CONFIRMED]).map((patient) => [patient.getUuid(), patient]));
    const patientRepository = {
        findOne: jest.fn(async (where: { uuid: string }) => patientsById.get(where.uuid) ?? null),
        getCreationRank: jest.fn(async (patientUuid: string) =>
            PatientRepository.getCreationRanks([...patientsById.values()]).get(patientUuid) ?? null,
        ),
    };
    const identityReader = new PatientIdentityReader(patientRepository as never);
    const reader = new PatientConfirmationReader(
        encounterRepository as never,
        patientRepository as never,
        identityReader,
    );

    return { reader, encounterRepository };
};

describe('PatientConfirmationReader.isAwaitingConfirmation', () => {
    it('confirms a provisional patient carrying a single encounter', () => {
        const { reader } = makeReader();

        expect(reader.isAwaitingConfirmation(PROVISIONAL, [makeEncounter()])).toBe(true);
    });

    it('keeps a confirmed patient out of the confirmation', () => {
        const { reader } = makeReader();

        expect(reader.isAwaitingConfirmation(CONFIRMED, [makeEncounter()])).toBe(false);
    });

    it('keeps a provisional patient without encounters out of the confirmation', () => {
        const { reader } = makeReader();

        expect(reader.isAwaitingConfirmation(PROVISIONAL, [])).toBe(false);
    });

    it('keeps a provisional patient carrying several encounters out of the confirmation', () => {
        const { reader } = makeReader();

        expect(
            reader.isAwaitingConfirmation(PROVISIONAL, [
                makeEncounter(),
                new Encounter({ therapistId: 'therapist-1', uuid: 'enc-2', patientId: PROVISIONAL.uuid }),
            ]),
        ).toBe(false);
    });
});

describe('PatientConfirmationReader.isVoiceConfirmationNeeded', () => {
    it('is false without a patient', async () => {
        const { reader } = makeReader();

        expect(await reader.isVoiceConfirmationNeeded(null)).toBe(false);
    });

    it('is false for a confirmed patient without reading its encounters', async () => {
        const { reader, encounterRepository } = makeReader();

        expect(await reader.isVoiceConfirmationNeeded(CONFIRMED)).toBe(false);
        expect(encounterRepository.findByPatient).not.toHaveBeenCalled();
    });

    it('is true for a provisional patient carrying a single encounter', async () => {
        const { reader } = makeReader({ patientEncounters: [makeEncounter()] });

        expect(await reader.isVoiceConfirmationNeeded(PROVISIONAL)).toBe(true);
    });

    it('is false for a provisional patient carrying several encounters', async () => {
        const { reader } = makeReader({
            patientEncounters: [makeEncounter(), makeEncounter()],
        });

        expect(await reader.isVoiceConfirmationNeeded(PROVISIONAL)).toBe(false);
    });
});

describe('PatientConfirmationReader.findClosestConfirmedPatient', () => {
    it('reads the suggested confirmed patient by its memorable label', async () => {
        const { reader } = makeReader();

        const closest = await reader.findClosestConfirmedPatient(
            makeEncounter(PROVISIONAL.uuid, CONFIRMED.uuid),
            PROVISIONAL.uuid,
        );

        expect(closest).toBeInstanceOf(NamedSubject);
        expect((closest as NamedSubject).label).toBe('The Wolf Man');
    });

    it('reads an unnamed confirmed patient by its creation rank', async () => {
        const { reader } = makeReader();

        const closest = await reader.findClosestConfirmedPatient(
            makeEncounter(PROVISIONAL.uuid, UNNAMED_CONFIRMED.uuid),
            PROVISIONAL.uuid,
        );

        expect(closest).toBeInstanceOf(NumberedSubject);
        expect((closest as NumberedSubject).patientRank).toBe(1);
    });

    it('ignores an encounter without suggested patient', async () => {
        const { reader } = makeReader();

        expect(await reader.findClosestConfirmedPatient(makeEncounter(), PROVISIONAL.uuid)).toBeNull();
    });

    it('ignores a suggestion pointing at the provisional patient itself', async () => {
        const { reader } = makeReader();

        expect(
            await reader.findClosestConfirmedPatient(
                makeEncounter(PROVISIONAL.uuid, PROVISIONAL.uuid),
                PROVISIONAL.uuid,
            ),
        ).toBeNull();
    });

    it('ignores an unknown suggested patient', async () => {
        const { reader } = makeReader();

        expect(
            await reader.findClosestConfirmedPatient(
                makeEncounter(PROVISIONAL.uuid, 'patient-missing'),
                PROVISIONAL.uuid,
            ),
        ).toBeNull();
    });

    it('ignores an unconfirmed suggested patient', async () => {
        const other = new Patient({ uuid: 'patient-other', isConfirmed: false });
        const { reader } = makeReader({ patients: [CONFIRMED, other] });

        expect(
            await reader.findClosestConfirmedPatient(
                makeEncounter(PROVISIONAL.uuid, other.uuid),
                PROVISIONAL.uuid,
            ),
        ).toBeNull();
    });
});
