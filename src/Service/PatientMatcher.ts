import { AppLogger } from '@/Core/AppLogger';
import { Container } from '@/Core/Container';
import type { Encounter } from '@/Entity/Encounter';
import { Patient } from '@/Entity/Patient';
import { type Biocode, SpeakerModelContract } from '@/InferenceModel/SpeakerRecognition';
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
    /** Recalibrated on 03/12 in WHT 512-d on the mean-centred front-end, the
     * same-channel regime production actually runs in
     * (fixtures-local/diarlab/calibrate_final_thresholds.py): the same patient
     * across pseudo-sessions scores 0.972-0.987 while the worst different-person
     * centroid of the same channel (the session's own therapist) peaks at 0.858
     * - 0.96 keeps a zero false-merge margin. The inter-day recall on real
     * multi-day sessions will refine it once those sessions exist. */
    public static readonly MULTI_SESSION_MATCH_THRESHOLD = 0.96;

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

        const patient = await this.patientRepository.persist(
            new Patient({
                biocode: patientBiocode.getVector(),
                biocodeModelVersion: SpeakerModelContract.MODEL_VERSION,
            }),
        );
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
