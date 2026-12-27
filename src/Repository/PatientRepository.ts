import { Container } from '@/Core/Container';
import { Database } from '@/Database/Database';
import { Patient } from '@/Entity/Patient';
import type { Biocode } from '@/InferenceModel/SpeakerRecognition/Biocode';
import { SpeakerModelContract } from '@/InferenceModel/SpeakerRecognition/SpeakerModelContract';
import { VectorMath } from '@/Math/VectorMath';
import { AbstractRepository } from './AbstractRepository';

export class PatientRepository extends AbstractRepository<Patient> {
    /** Every patient, oldest first: the creation rank is the stable pseudonym number. */
    public async findAllInCreationOrder(): Promise<Patient[]> {
        return this.find({}, { orderBy: { createdAt: 'asc' } });
    }

    /** The patient's 1-based creation rank, null when the uuid is unknown. */
    public async getCreationRankOf(patientUuid: string): Promise<number | null> {
        const patients = await this.findAllInCreationOrder();
        const index = patients.findIndex((patient) => patient.getUuid() === patientUuid);

        return index === -1 ? null : index + 1;
    }

    /** The stored patient whose biocode sits closest to the given one at or
     * above the threshold, skipping legacy or other-model rows. Static for the tests. */
    public async findClosestByBiocode(
        biocode: Biocode,
        threshold: number,
    ): Promise<{ patient: Patient; similarity: number } | null> {
        return PatientRepository.getClosestPatientOf(await this.findAll(), biocode, threshold);
    }

    private static getClosestPatientOf(
        patients: readonly Patient[],
        biocode: Biocode,
        threshold: number,
    ): { patient: Patient; similarity: number } | null {
        let best: { patient: Patient; similarity: number } | null = null;
        let bestSimilarity = threshold;
        for (const patient of patients) {
            const storedBiocode = patient.getBiocode();
            if (
                !Array.isArray(storedBiocode) ||
                !biocode.isCompatibleWith(storedBiocode.length) ||
                !SpeakerModelContract.isCompatible(patient.getBiocodeModelVersion())
            ) {
                continue;
            }
            const similarity = VectorMath.getCosineOf(biocode.getVector(), storedBiocode);
            if (similarity >= bestSimilarity) {
                best = { patient, similarity };
                bestSimilarity = similarity;
            }
        }

        return best;
    }
}

Container.register(PatientRepository, () => Database.getEntityManager().getRepository(Patient));
