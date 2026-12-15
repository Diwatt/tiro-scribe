import { Container } from '@/Core/Container';
import type { Encounter } from '@/Entity/Encounter';
import { EncounterRepository } from '@/Repository/EncounterRepository';
import { EncounterProsodyReadingLoader } from './EncounterProsodyReadingLoader';
import type { EncounterProsodyReading } from './Value/EncounterProsodyReading';
import { HabitStatus } from './Value/HabitStatus';

/**
 * PatientProsodyBaselineLoader - the patient's comparable encounters strictly
 * before the one analysed: same measured artifacts (pitch model and DSP
 * version), enough subject speech (10 patient turns or 3 spoken minutes) and at
 * least half of the subject turns voiced. The five most recent ones, oldest
 * first, so the current encounter never dilutes its own baseline.
 */
export class PatientProsodyBaselineLoader {
    public static readonly MIN_PATIENT_TURNS = 10;
    public static readonly MIN_SPOKEN_MS = 180_000;
    public static readonly MIN_VOICED_TURN_RATIO = 0.5;

    public constructor(
        private readonly encounterRepository: EncounterRepository,
        private readonly readingLoader: EncounterProsodyReadingLoader,
    ) {}

    public async loadBefore(
        encounter: Encounter,
        currentReading: EncounterProsodyReading,
    ): Promise<readonly EncounterProsodyReading[]> {
        const patientId = encounter.getPatientId();
        if (patientId === null) {
            return [];
        }
        const candidates = (await this.encounterRepository.findByPatient(patientId)).filter((candidate) =>
            PatientProsodyBaselineLoader.isStrictlyBefore(encounter, candidate),
        );
        const comparableReadings: EncounterProsodyReading[] = [];
        for (const candidate of candidates) {
            if (comparableReadings.length >= HabitStatus.REQUIRED_ENCOUNTERS) {
                break;
            }
            const reading = await this.readingLoader.read(candidate);
            if (PatientProsodyBaselineLoader.isComparable(reading, currentReading)) {
                comparableReadings.push(reading);
            }
        }

        return comparableReadings.reverse();
    }

    private static isComparable(candidate: EncounterProsodyReading, current: EncounterProsodyReading): boolean {
        if (candidate.dspVersion === '' || candidate.dspVersion !== current.dspVersion) {
            return false;
        }
        if (candidate.modelVersion === '' || candidate.modelVersion !== current.modelVersion) {
            return false;
        }
        if (candidate.nbPatientTurns === 0) {
            return false;
        }
        const hasEnoughSpeech =
            candidate.nbPatientTurns >= PatientProsodyBaselineLoader.MIN_PATIENT_TURNS ||
            candidate.spokenMs >= PatientProsodyBaselineLoader.MIN_SPOKEN_MS;
        if (!hasEnoughSpeech) {
            return false;
        }

        return (
            candidate.nbVoicedPatientTurns / candidate.nbPatientTurns >=
            PatientProsodyBaselineLoader.MIN_VOICED_TURN_RATIO
        );
    }

    private static isStrictlyBefore(encounter: Encounter, candidate: Encounter): boolean {
        if (candidate.getUuid() === encounter.getUuid()) {
            return false;
        }

        return candidate.getCreatedAt().valueOf() < encounter.getCreatedAt().valueOf();
    }
}

Container.register(
    PatientProsodyBaselineLoader,
    () =>
        new PatientProsodyBaselineLoader(
            Container.get(EncounterRepository),
            Container.get(EncounterProsodyReadingLoader),
        ),
);
