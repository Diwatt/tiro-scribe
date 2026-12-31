import { AppLogger } from '@/Core/AppLogger';
import { Container } from '@/Core/Container';
import type { Encounter } from '@/Entity/Encounter';
import { Patient } from '@/Entity/Patient';
import { type Biocode, SpeakerModelContract } from '@/InferenceModel/SpeakerRecognition';
import { EncounterRepository } from '@/Repository/EncounterRepository';
import { PatientRepository } from '@/Repository/PatientRepository';
import type { PatientCandidate } from '@/Repository/Value/PatientCandidate';

/**
 * PatientMatcher - the multi-session identity: the patient repository offers
 * the compatible patients, confirmed or provisional, whose biocode clears the
 * candidate floor, and the matcher either silently attaches the encounter
 * above the calibrated thresholds, or creates a provisional patient waiting
 * for the user confirmation (DESIGN §2.3 B). A suggested candidate is always
 * a confirmed patient. An encounter that already carries an explicit patient
 * keeps it: the matcher never overwrites a manual attachment.
 */
export class PatientMatcher {
    /** Calibrated on CAM++ 250f (Mac, 27/12): 16 same-speaker pairs scored
     * 0.855-0.978 while 27 impostors stayed at or below 0.386. The same-room /
     * same-mic revalidation on 10-20 real sessions is still planned. */
    public static readonly AUTO_ATTACH_THRESHOLD = 0.82;
    /** Minimum best-minus-second margin for a silent automatic attachment. */
    public static readonly AUTO_ATTACH_MIN_MARGIN = 0.15;
    /** Lower bound of the grey zone proposing the closest subject to the user. */
    public static readonly CANDIDATE_FLOOR = 0.55;
    /** Minimum best-minus-second margin to name one closest candidate. */
    public static readonly CANDIDATE_MIN_MARGIN = 0.05;

    public constructor(
        private readonly patientRepository: PatientRepository,
        private readonly encounterRepository: EncounterRepository,
        private readonly logger: AppLogger,
    ) {}

    /** Attaches the encounter to a matching confirmed patient, to a provisional
     * one, or creates the confirmed first patient of the app. */
    public async attachMatchingPatient(
        encounter: Encounter,
        patientBiocode: Biocode,
        patientSpeechMs = 0,
    ): Promise<void> {
        const attachedPatientUuid = encounter.getPatientId();
        if (attachedPatientUuid !== null) {
            this.logger.debug('[PatientMatcher] encounter keeps its attached patient', {
                encounterUuid: encounter.getUuid(),
                patientUuid: attachedPatientUuid,
            });

            return;
        }

        const weight = PatientMatcher.getSessionWeight(patientSpeechMs);
        if (!(await this.patientRepository.hasConfirmedCompatiblePatient(patientBiocode))) {
            const patient = await this.createPatient(patientBiocode, weight, true);
            await this.encounterRepository.attachPatient(encounter, patient.getUuid(), null);
            this.logger.debug('[PatientMatcher] first patient created', {
                encounterUuid: encounter.getUuid(),
                patientUuid: patient.getUuid(),
                weight,
            });

            return;
        }

        const candidates = await this.patientRepository.findCandidatesByBiocode(
            patientBiocode,
            PatientMatcher.CANDIDATE_FLOOR,
            2,
        );
        const best = candidates[0] ?? null;
        const second = candidates[1] ?? null;
        if (
            best !== null &&
            PatientMatcher.isAboveThreshold(
                best,
                second,
                PatientMatcher.AUTO_ATTACH_THRESHOLD,
                PatientMatcher.AUTO_ATTACH_MIN_MARGIN,
            )
        ) {
            await this.encounterRepository.attachPatient(encounter, best.patient.getUuid(), null);
            await this.patientRepository.mergeBiocode(best.patient, patientBiocode, weight);
            this.logger.debug('[PatientMatcher] encounter attached to an existing patient', {
                encounterUuid: encounter.getUuid(),
                patientUuid: best.patient.getUuid(),
                similarity: PatientMatcher.roundThousandths(best.similarity),
                margin: PatientMatcher.getMargin(best, second),
                weight,
            });

            return;
        }

        const suggestedPatientId = await this.getSuggestedPatientId(patientBiocode);
        const provisional = await this.createPatient(patientBiocode, weight, false);
        await this.encounterRepository.attachPatient(encounter, provisional.getUuid(), suggestedPatientId);
        this.logger.debug('[PatientMatcher] provisional patient created', {
            encounterUuid: encounter.getUuid(),
            patientUuid: provisional.getUuid(),
            suggestedPatientId,
            similarity: best === null ? null : PatientMatcher.roundThousandths(best.similarity),
            margin: best === null ? null : PatientMatcher.getMargin(best, second),
            weight,
        });
    }

    /** The closest confirmed candidate when the grey zone names one; a provisional subject is never suggested. */
    private async getSuggestedPatientId(patientBiocode: Biocode): Promise<string | null> {
        const candidates = await this.patientRepository.findConfirmedCandidatesByBiocode(
            patientBiocode,
            PatientMatcher.CANDIDATE_FLOOR,
            2,
        );
        const best = candidates[0] ?? null;
        const second = candidates[1] ?? null;
        if (
            best === null ||
            !PatientMatcher.isAboveThreshold(
                best,
                second,
                PatientMatcher.CANDIDATE_FLOOR,
                PatientMatcher.CANDIDATE_MIN_MARGIN,
            )
        ) {
            return null;
        }

        return best.patient.getUuid();
    }

    private static isAboveThreshold(
        candidate: PatientCandidate,
        second: PatientCandidate | null,
        threshold: number,
        minMargin: number,
    ): boolean {
        if (candidate.similarity < threshold) {
            return false;
        }
        if (second === null) {
            return true;
        }

        return candidate.similarity - second.similarity >= minMargin;
    }

    private static getMargin(candidate: PatientCandidate, second: PatientCandidate | null): number | null {
        return second === null ? null : PatientMatcher.roundThousandths(candidate.similarity - second.similarity);
    }

    /** The cumulative biocode weight of one session: its patient speech in
     * seconds, or one session when the duration is unavailable. */
    private static getSessionWeight(patientSpeechMs: number): number {
        return patientSpeechMs > 0 ? patientSpeechMs / 1000 : 1;
    }

    private static roundThousandths(value: number): number {
        return Math.round(value * 1000) / 1000;
    }

    private async createPatient(patientBiocode: Biocode, weight: number, isConfirmed: boolean): Promise<Patient> {
        const displayRank = await this.patientRepository.getNextDisplayRank();

        return this.patientRepository.persist(
            new Patient({
                biocode: patientBiocode.getVector(),
                biocodeModelVersion: SpeakerModelContract.MODEL_VERSION,
                biocodeWeight: weight,
                displayRank,
                isConfirmed,
            }),
        );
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
