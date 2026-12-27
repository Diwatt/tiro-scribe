import { Container } from '@/Core/Container';
import { Database } from '@/Database/Database';
import { Patient } from '@/Entity/Patient';
import type { Biocode } from '@/InferenceModel/SpeakerRecognition/Biocode';
import { SpeakerModelContract } from '@/InferenceModel/SpeakerRecognition/SpeakerModelContract';
import { VectorMath } from '@/Math/VectorMath';
import { AbstractRepository } from './AbstractRepository';
import { PatientCandidate } from './Value/PatientCandidate';

export class PatientRepository extends AbstractRepository<Patient> {
    /** Every patient, oldest first: the creation rank is the stable pseudonym number. */
    public async findAllInCreationOrder(): Promise<Patient[]> {
        return this.find({}, { orderBy: { createdAt: 'asc' } });
    }

    /** The effective display rank of every patient: persisted on new rows, creation order for legacy rows. */
    public static getCreationRanksOf(patients: readonly Patient[]): Map<string, number> {
        const ranks = new Map<string, number>();
        const explicitRanks = new Set<number>();
        for (const patient of patients) {
            const rank = patient.getDisplayRank();
            if (rank > 0) {
                ranks.set(patient.getUuid(), rank);
                explicitRanks.add(rank);
            }
        }
        patients.forEach((patient, index) => {
            if (ranks.has(patient.getUuid())) {
                return;
            }
            let rank = index + 1;
            while (explicitRanks.has(rank)) {
                rank += 1;
            }
            ranks.set(patient.getUuid(), rank);
        });

        return ranks;
    }

    /** The patient's 1-based creation rank, null when the uuid is unknown. */
    public async getCreationRankOf(patientUuid: string): Promise<number | null> {
        const patients = await this.findAllInCreationOrder();

        return PatientRepository.getCreationRanksOf(patients).get(patientUuid) ?? null;
    }

    /** The next monotone display rank: deleting a provisional patient never renumbers the others. */
    public async getNextDisplayRankOf(): Promise<number> {
        const ranks = PatientRepository.getCreationRanksOf(await this.findAllInCreationOrder());
        let maxRank = 0;
        for (const rank of ranks.values()) {
            maxRank = Math.max(maxRank, rank);
        }

        return maxRank + 1;
    }

    /** The stored patient whose biocode sits closest to the given one at or
     * above the threshold, skipping legacy or other-model rows. Static for the tests. */
    public async findClosestByBiocode(
        biocode: Biocode,
        threshold: number,
    ): Promise<PatientCandidate | null> {
        const candidates = await this.findCandidatesByBiocode(biocode, threshold, 1);

        return candidates[0] ?? null;
    }

    /** The confirmed compatible patients whose biocode clears the floor, closest first. */
    public async findCandidatesByBiocode(
        biocode: Biocode,
        floor: number,
        limit: number = 2,
    ): Promise<PatientCandidate[]> {
        return PatientRepository.getCandidatesOf(await this.findAll(), biocode, floor, limit);
    }

    /** Whether a confirmed compatible patient already exists: the first app subject is confirmed without asking. */
    public async hasConfirmedCompatiblePatient(biocode: Biocode): Promise<boolean> {
        const patients = await this.findAll();

        return patients.some((patient) => PatientRepository.isComparablePatient(patient, biocode));
    }

    /** Folds one confirmed session biocode into the patient's cumulative unit biocode.
     * A provisional patient never absorbs a session; another-model rows are never merged. */
    public async mergeConfirmedBiocode(
        patient: Patient,
        sessionBiocode: Biocode,
        weight: number,
    ): Promise<void> {
        await this.runWrite(async (entityManager) => {
            const stored = await entityManager.findOne(Patient, { uuid: patient.getUuid() });
            if (stored === null || !stored.getIsConfirmed()) {
                return;
            }
            if (!SpeakerModelContract.isCompatible(stored.getBiocodeModelVersion())) {
                return;
            }
            const storedBiocode = stored.getBiocode();
            if (
                !Array.isArray(storedBiocode) ||
                storedBiocode.length === 0 ||
                !sessionBiocode.isCompatibleWith(storedBiocode.length)
            ) {
                return;
            }
            stored.mergeBiocode(sessionBiocode.getVector(), weight);
            entityManager.persist(stored);
            await entityManager.flush();
        });
        this.forgetCachedPatient(patient.getUuid());
    }

    private static getCandidatesOf(
        patients: readonly Patient[],
        biocode: Biocode,
        floor: number,
        limit: number,
    ): PatientCandidate[] {
        if (limit <= 0) {
            return [];
        }
        const candidates: PatientCandidate[] = [];
        for (const patient of patients) {
            if (!PatientRepository.isComparablePatient(patient, biocode)) {
                continue;
            }
            const similarity = VectorMath.getCosineOf(biocode.getVector(), patient.getBiocode());
            if (similarity >= floor) {
                candidates.push(new PatientCandidate(patient, similarity));
            }
        }

        return candidates.sort((first, second) => second.similarity - first.similarity).slice(0, limit);
    }

    private static isComparablePatient(patient: Patient, biocode: Biocode): boolean {
        if (!patient.getIsConfirmed()) {
            return false;
        }
        const storedBiocode = patient.getBiocode();

        return (
            Array.isArray(storedBiocode) &&
            storedBiocode.length > 0 &&
            biocode.isCompatibleWith(storedBiocode.length) &&
            SpeakerModelContract.isCompatible(patient.getBiocodeModelVersion())
        );
    }

    private forgetCachedPatient(patientUuid: string): void {
        const unitOfWork = this.getEntityManager().getUnitOfWork();
        const cached = unitOfWork.tryGetById(Patient, { uuid: patientUuid });
        if (cached != null) {
            unitOfWork.unsetIdentity(cached);
        }
    }
}

Container.register(PatientRepository, () => Database.getEntityManager().getRepository(Patient));
