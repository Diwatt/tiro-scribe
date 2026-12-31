import { Encounter } from '@/Entity';
import { PatientNotFoundException } from '@/Exception';
import type { EncounterRepository, PatientRepository } from '@/Repository';
import { PatientSearchLoader } from '@/ViewModel/PatientSearch/PatientSearchLoader';

const ENCOUNTER = new Encounter({ therapistId: 'therapist-1', uuid: 'enc-1', patientId: 'patient-1' });

const makeLoader = (patientUuids: readonly string[]) => {
    const patientRepository = {
        exists: jest.fn(async (patientUuid: string) => patientUuids.includes(patientUuid)),
    };
    const encounterRepository = { findByPatient: jest.fn().mockResolvedValue([ENCOUNTER]) };
    const loader = new PatientSearchLoader(
        patientRepository as unknown as PatientRepository,
        encounterRepository as unknown as EncounterRepository,
    );

    return { loader, encounterRepository };
};

describe('PatientSearchLoader', () => {
    it('returns the encounters of the existing subject', async () => {
        const { loader, encounterRepository } = makeLoader(['patient-1']);

        await expect(loader.load('patient-1')).resolves.toEqual([ENCOUNTER]);
        expect(encounterRepository.findByPatient).toHaveBeenCalledWith('patient-1');
    });

    it('rejects an unknown subject with PatientNotFoundException', async () => {
        const { loader, encounterRepository } = makeLoader(['patient-1']);

        await expect(loader.load('patient-unknown')).rejects.toBeInstanceOf(PatientNotFoundException);
        expect(encounterRepository.findByPatient).not.toHaveBeenCalled();
    });
});
