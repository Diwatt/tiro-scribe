import { Container } from '@/Core/Container';
import type { EncounterSubject, Patient } from '@/Entity';
import { NamedSubject, NumberedSubject } from '@/Entity';
import { PatientRepository } from '@/Repository/PatientRepository';

/**
 * PatientIdentityReader - the one reading of how a patient reads: the memorable
 * label the therapist gave it, or the numbered pseudonym of its creation rank.
 * A patient with neither has no identity.
 */
export class PatientIdentityReader {
    public constructor(private readonly patientRepository: PatientRepository) {}

    /** The identity of a patient read by uuid, null when the row is gone. */
    public async read(patientId: string): Promise<EncounterSubject | null> {
        const patient = await this.patientRepository.findOne({ uuid: patientId });
        if (patient === null) {
            return null;
        }

        return await this.readFor(patient);
    }

    /** The identity of one loaded patient: its label, else its creation rank. */
    public async readFor(patient: Patient): Promise<EncounterSubject | null> {
        if (PatientIdentityReader.hasLabel(patient)) {
            return PatientIdentityReader.build(patient, null);
        }
        const patientRank = await this.patientRepository.getCreationRank(patient.getUuid());

        return PatientIdentityReader.build(patient, patientRank);
    }

    /** The identity of every loaded patient, keyed by uuid. */
    public readAll(patients: readonly Patient[]): ReadonlyMap<string, EncounterSubject> {
        const ranks = PatientRepository.getCreationRanks(patients);
        const identities = new Map<string, EncounterSubject>();
        for (const patient of patients) {
            const identity = PatientIdentityReader.build(patient, ranks.get(patient.getUuid()) ?? null);
            if (identity !== null) {
                identities.set(patient.getUuid(), identity);
            }
        }

        return identities;
    }

    private static build(patient: Patient, patientRank: number | null): EncounterSubject | null {
        const label = patient.getMemorableLabel();
        if (label !== null) {
            return new NamedSubject(patient.getUuid(), label);
        }
        if (patientRank === null) {
            return null;
        }

        return new NumberedSubject(patient.getUuid(), patientRank);
    }

    private static hasLabel(patient: Patient): boolean {
        return patient.getMemorableLabel() !== null;
    }
}

Container.register(
    PatientIdentityReader,
    () => new PatientIdentityReader(Container.get(PatientRepository)),
);
