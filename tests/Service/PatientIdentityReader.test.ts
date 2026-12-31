jest.mock('@/Core/Container', () => ({
    Container: {
        register: jest.fn(),
        get: jest.fn(() => undefined),
    },
}));

import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import { EncounterPatientVerdict, NamedPatient, NumberedPatient, Patient } from '@/Entity';
import type { PatientRepository } from '@/Repository/PatientRepository';
import { PatientIdentityReader } from '@/Service/PatientIdentityReader';

dayjs.extend(utc);

const NAMED = new Patient({
    uuid: 'patient-named',
    createdAt: dayjs.utc('2026-01-02T10:00:00Z'),
    displayRank: 2,
    memorableLabel: 'The Wolf Man',
});
const NUMBERED = new Patient({
    uuid: 'patient-numbered',
    createdAt: dayjs.utc('2026-01-01T10:00:00Z'),
    displayRank: 1,
});

const makeReader = (
    options: { patient?: Patient | null; creationRank?: number | null } = {},
): { reader: PatientIdentityReader; patientRepository: { findOne: jest.Mock; getCreationRank: jest.Mock } } => {
    const patientRepository = {
        findOne: jest.fn(async () => options.patient ?? null),
        getCreationRank: jest.fn(async () => options.creationRank ?? null),
    };

    return {
        reader: new PatientIdentityReader(patientRepository as unknown as PatientRepository),
        patientRepository,
    };
};

describe('PatientIdentityReader.readAll', () => {
    it('reads a named patient by its memorable label and an unnamed one by its creation rank', () => {
        const { reader } = makeReader();

        const identities = reader.readAll([NUMBERED, NAMED]);

        const named = identities.get(NAMED.uuid);
        expect(named?.verdict).toBe(EncounterPatientVerdict.Named);
        expect(named).toBeInstanceOf(NamedPatient);
        expect((named as NamedPatient).label).toBe('The Wolf Man');
        const numbered = identities.get(NUMBERED.uuid);
        expect(numbered?.verdict).toBe(EncounterPatientVerdict.Numbered);
        expect(numbered).toBeInstanceOf(NumberedPatient);
        expect((numbered as NumberedPatient).patientRank).toBe(1);
    });

    it('returns an empty map without patients', () => {
        const { reader } = makeReader();

        expect(reader.readAll([]).size).toBe(0);
    });
});

describe('PatientIdentityReader.read', () => {
    it('reads a named patient without asking for its creation rank', async () => {
        const { reader, patientRepository } = makeReader({ patient: NAMED });

        const identity = await reader.read(NAMED.uuid);

        expect(identity).toBeInstanceOf(NamedPatient);
        expect((identity as NamedPatient).label).toBe('The Wolf Man');
        expect(patientRepository.getCreationRank).not.toHaveBeenCalled();
    });

    it('reads an unnamed patient by its creation rank', async () => {
        const { reader } = makeReader({ patient: NUMBERED, creationRank: 4 });

        const identity = await reader.read(NUMBERED.uuid);

        expect(identity).toBeInstanceOf(NumberedPatient);
        expect((identity as NumberedPatient).patientRank).toBe(4);
    });

    it('returns null when the patient row is gone', async () => {
        const { reader } = makeReader({ patient: null });

        expect(await reader.read('patient-missing')).toBeNull();
    });

    it('returns null for an unnamed patient without a creation rank', async () => {
        const { reader } = makeReader({ patient: NUMBERED, creationRank: null });

        expect(await reader.read(NUMBERED.uuid)).toBeNull();
    });
});
