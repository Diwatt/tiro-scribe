import { AppLogger } from '@/Core/AppLogger';
import { Container } from '@/Core/Container';
import type { Encounter } from '@/Entity/Encounter';
import { Patient } from '@/Entity/Patient';
import type { Biocode } from '@/InferenceModel/SpeakerRecognition';
import { EncounterRepository } from '@/Repository/EncounterRepository';
import { PatientRepository } from '@/Repository/PatientRepository';

/**
 * PatientMatcher - the multi-session identity: the patient repository finds
 * the stored patient whose biocode is closest to the one the diarization
 * extracted, and the matcher attaches the encounter to that best match at the
 * calibrated multi-session threshold, creating the patient row when nobody
 * matches. An encounter that already carries an explicit patient keeps it: the
 * matcher never overwrites a manual attachment.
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

        const best = await this.patientRepository.findClosestByBiocode(
            patientBiocode,
            PatientMatcher.MULTI_SESSION_MATCH_THRESHOLD,
        );
        if (best !== null) {
            await this.encounterRepository.attachPatient(encounter, best.patient.getUuid());
            this.logger.debug('[PatientMatcher] encounter attached to an existing patient', {
                encounterUuid: encounter.getUuid(),
                patientUuid: best.patient.getUuid(),
                similarity: PatientMatcher.roundThousandths(best.similarity),
            });

            return;
        }

        const patient = await this.patientRepository.persist(new Patient({ biocode: patientBiocode.getVector() }));
        await this.encounterRepository.attachPatient(encounter, patient.getUuid());
        this.logger.debug('[PatientMatcher] new patient created', {
            encounterUuid: encounter.getUuid(),
            patientUuid: patient.getUuid(),
        });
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
