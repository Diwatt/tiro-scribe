import { Container } from '@/Core/Container';
import { PatientNotFoundException } from '@/Exception';
import { EncounterRepository, PatientRepository } from '@/Repository';
import { PatientIdentityReader } from '@/Service/PatientIdentityReader';
import { LoadedPatientSearch } from './Value/LoadedPatientSearch';

/**
 * PatientSearchLoader - the subject and the encounters scoped to the subject
 * search screen, failing when the subject does not exist.
 */
export class PatientSearchLoader {
    public constructor(
        private readonly patientRepository: PatientRepository,
        private readonly encounterRepository: EncounterRepository,
        private readonly identityReader: PatientIdentityReader,
    ) {}

    public async load(patientUuid: string): Promise<LoadedPatientSearch> {
        const patient = await this.patientRepository.findOne({ uuid: patientUuid });
        if (patient === null) {
            throw new PatientNotFoundException(patientUuid);
        }
        const encounterPatient = await this.identityReader.readFor(patient);
        const encounters = await this.encounterRepository.findByPatient(patientUuid);

        return new LoadedPatientSearch(encounterPatient, encounters);
    }
}

Container.register(
    PatientSearchLoader,
    () =>
        new PatientSearchLoader(
            Container.get(PatientRepository),
            Container.get(EncounterRepository),
            Container.get(PatientIdentityReader),
        ),
);
