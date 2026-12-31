import { Container } from '@/Core/Container';
import type { Encounter } from '@/Entity';
import { PatientNotFoundException } from '@/Exception';
import { EncounterRepository, PatientRepository } from '@/Repository';

/**
 * PatientSearchLoader - the encounters scoped to the subject search screen,
 * failing when the subject does not exist.
 */
export class PatientSearchLoader {
    public constructor(
        private readonly patientRepository: PatientRepository,
        private readonly encounterRepository: EncounterRepository,
    ) {}

    public async load(patientUuid: string): Promise<readonly Encounter[]> {
        await this.assertPatientExists(patientUuid);

        return this.encounterRepository.findByPatient(patientUuid);
    }

    private async assertPatientExists(patientUuid: string): Promise<void> {
        if (!(await this.patientRepository.exists(patientUuid))) {
            throw new PatientNotFoundException(patientUuid);
        }
    }
}

Container.register(
    PatientSearchLoader,
    () => new PatientSearchLoader(Container.get(PatientRepository), Container.get(EncounterRepository)),
);
