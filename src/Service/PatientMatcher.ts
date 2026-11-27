import { AppLogger } from '@/Core/AppLogger';
import { Container } from '@/Core/Container';
import type { Encounter } from '@/Entity/Encounter';
import { Patient } from '@/Entity/Patient';
import { Biocode } from '@/InferenceModel/SpeakerRecognition';
import { EncounterRepository } from '@/Repository/EncounterRepository';
import { PatientRepository } from '@/Repository/PatientRepository';

/**
 * PatientMatcher - the multi-session identity: compares the patient biocode
 * the diarization extracted against the stored patients at the calibrated
 * multi-session threshold and attaches the encounter to the best match,
 * creating the patient row when nobody matches. An encounter that already
 * carries an explicit patient keeps it: the matcher never overwrites a
 * manual attachment.
 */
export class PatientMatcher {
    /** Calibrated on 09/11 (Gloria fixtures, patient-patient pairs, EER 6,25 %) —
     * below the 0,40 verification threshold: two sessions of the same patient are
     * farther apart than two voices of one session. */
    public static readonly MULTI_SESSION_MATCH_THRESHOLD = 0.38;

    public constructor(
        private readonly patientRepository: PatientRepository,
        private readonly encounterRepository: EncounterRepository,
        private readonly logger: AppLogger,
    ) {}

    public async attachMatchingPatient(encounter: Encounter, patientBiocode: Biocode): Promise<void> {
        const attachedPatientUuid = encounter.getPatientId();
        if (attachedPatientUuid !== null) {
            this.logger.debug('[PatientMatcher] encounter keeps its attached patient', {
                encounterUuid: encounter.getUuid(),
                patientUuid: attachedPatientUuid,
            });

            return;
        }

        const best = await this.findBestMatch(patientBiocode);
        if (best !== null) {
            await this.encounterRepository.attachPatient(encounter, best.patientUuid);
            this.logger.debug('[PatientMatcher] encounter attached to an existing patient', {
                encounterUuid: encounter.getUuid(),
                patientUuid: best.patientUuid,
                similarity: PatientMatcher.roundThousandths(best.similarity),
            });

            return;
        }

        const patient = await this.patientRepository.persist(new Patient({ biocode: patientBiocode.projectedVector }));
        await this.encounterRepository.attachPatient(encounter, patient.getUuid());
        this.logger.debug('[PatientMatcher] new patient created', {
            encounterUuid: encounter.getUuid(),
            patientUuid: patient.getUuid(),
        });
    }

    /** The closest stored patient at or above the multi-session threshold,
     * null when every stored biocode is farther away. Biocode rows that are
     * not measured vectors (legacy empty strings) never match. */
    private async findBestMatch(patientBiocode: Biocode): Promise<{ patientUuid: string; similarity: number } | null> {
        const patients = await this.patientRepository.findAll();
        let best: { patientUuid: string; similarity: number } | null = null;
        let bestSimilarity = PatientMatcher.MULTI_SESSION_MATCH_THRESHOLD;
        for (const patient of patients) {
            const storedBiocode = patient.getBiocode();
            if (!Array.isArray(storedBiocode) || storedBiocode.length === 0) {
                continue;
            }
            const similarity = patientBiocode.getSimilarityTo(new Biocode(storedBiocode, 1, patient.getCreatedAt()));
            if (similarity >= bestSimilarity) {
                best = { patientUuid: patient.getUuid(), similarity };
                bestSimilarity = similarity;
            }
        }

        return best;
    }

    private static roundThousandths(value: number): number {
        return Math.round(value * 1000) / 1000;
    }
}

Container.register(
    PatientMatcher,
    () =>
        new PatientMatcher(
            Container.get(PatientRepository),
            Container.get(EncounterRepository),
            Container.get(AppLogger),
        ),
);
