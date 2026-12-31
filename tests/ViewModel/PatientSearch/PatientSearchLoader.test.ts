import { Encounter, NamedPatient, Patient } from '@/Entity';
import { PatientNotFoundException } from '@/Exception';
import type { EncounterRepository, PatientRepository } from '@/Repository';
import type { PatientIdentityReader } from '@/Service/PatientIdentityReader';
import { PatientSearchLoader } from '@/ViewModel/PatientSearch/PatientSearchLoader';

const ENCOUNTER = new Encounter({ therapistId: 'therapist-1', uuid: 'enc-1', patientId: 'patient-1' });

const SUBJECT = new NamedPatient('patient-1', 'Subject Lotus');

const makeLoader = (patientUuids: readonly string[]) => {
    const patientRepository = {
        findOne: jest.fn(async ({ uuid }: { uuid: string }) =>
            patientUuids.includes(uuid) ? new Patient({ uuid, displayRank: 1 }) : null,
        ),
    };
    const encounterRepository = { findByPatient: jest.fn().mockResolvedValue([ENCOUNTER]) };
    const loader = new PatientSearchLoader(
        patientRepository as unknown as PatientRepository,
        encounterRepository as unknown as EncounterRepository,
        { readFor: async () => SUBJECT } as unknown as PatientIdentityReader,
    );

    return { loader, encounterRepository };
};

describe('PatientSearchLoader', () => {
    it('returns the existing subject and its encounters', async () => {
        const { loader, encounterRepository } = makeLoader(['patient-1']);

        await expect(loader.load('patient-1')).resolves.toEqual({ subject: SUBJECT, encounters: [ENCOUNTER] });
        expect(encounterRepository.findByPatient).toHaveBeenCalledWith('patient-1');
    });

    it('rejects an unknown subject with PatientNotFoundException', async () => {
        const { loader, encounterRepository } = makeLoader(['patient-1']);

        await expect(loader.load('patient-unknown')).rejects.toBeInstanceOf(PatientNotFoundException);
        expect(encounterRepository.findByPatient).not.toHaveBeenCalled();
    });
});
