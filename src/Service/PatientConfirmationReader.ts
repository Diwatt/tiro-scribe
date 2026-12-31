import { Container } from '@/Core/Container';
import type { Encounter, EncounterPatient, Patient } from '@/Entity';
import { EncounterRepository } from '@/Repository/EncounterRepository';
import { PatientRepository } from '@/Repository/PatientRepository';
import { PatientIdentityReader } from './PatientIdentityReader';

/**
 * PatientConfirmationReader - the one reading of the voice-confirmation rules:
 * a provisional voice waits for confirmation while its patient is unconfirmed
 * and carries at least one encounter, and the encounter names its closest
 * confirmed subject when the unique suggestion points to one.
 */
export class PatientConfirmationReader {
    public constructor(
        private readonly encounterRepository: EncounterRepository,
        private readonly patientRepository: PatientRepository,
        private readonly identityReader: PatientIdentityReader,
    ) {}

    /** The confirmed patient the voice resembles, when the suggestion is unique;
     * its identity for the display, null otherwise. */
    public async findClosestConfirmedPatient(
        encounter: Encounter,
        provisionalPatientId: string,
    ): Promise<EncounterPatient | null> {
        const suggestedPatientId = encounter.getSuggestedPatientId();
        if (suggestedPatientId === null || suggestedPatientId === provisionalPatientId) {
            return null;
        }
        const suggestedPatient = await this.patientRepository.findOne({ uuid: suggestedPatientId });
        if (suggestedPatient === null || !suggestedPatient.getIsConfirmed()) {
            return null;
        }

        return await this.identityReader.readFor(suggestedPatient);
    }

    /** A provisional voice waits for confirmation while its patient is
     * unconfirmed and still carries at least one encounter. */
    public isAwaitingConfirmation(patient: Patient, patientEncounters: readonly Encounter[]): boolean {
        return !patient.getIsConfirmed() && patientEncounters.length >= 1;
    }

    /** The same rule when the caller did not load the patient's encounters. */
    public async isVoiceConfirmationNeeded(patient: Patient | null): Promise<boolean> {
        if (patient === null || patient.getIsConfirmed()) {
            return false;
        }
        const patientEncounters = await this.encounterRepository.findByPatient(patient.getUuid());

        return this.isAwaitingConfirmation(patient, patientEncounters);
    }
}

Container.register(
    PatientConfirmationReader,
    () =>
        new PatientConfirmationReader(
            Container.get(EncounterRepository),
            Container.get(PatientRepository),
            Container.get(PatientIdentityReader),
        ),
);
