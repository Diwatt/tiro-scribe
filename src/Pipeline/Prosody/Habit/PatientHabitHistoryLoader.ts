import { Container } from '@/Core/Container';
import type { Encounter } from '@/Entity/Encounter';
import { EncounterRepository } from '@/Repository/EncounterRepository';
import { EncounterProsodyReadingLoader } from '../Reading/EncounterProsodyReadingLoader';
import type { EncounterProsodyMeasurement } from '../Reading/Value/EncounterProsodyMeasurement';
import { HabitStatus } from './Value/HabitStatus';

/**
 * PatientHabitHistoryLoader - the comparable history before the current
 * encounter: the repository query (patient, date, device, SNR floor) is
 * EncounterRepository's; the measurement-level comparability rules live here.
 */
export class PatientHabitHistoryLoader {
    public static readonly MIN_PATIENT_TURNS = 10;
    public static readonly MIN_SPOKEN_MS = 180_000;
    public static readonly MIN_VOICED_TURN_RATIO = 0.5;
    /** Below this speech-over-noise ratio an encounter is not comparable; an unmeasurable floor (null) never is either. */
    public static readonly MIN_COMPARABLE_SIGNAL_TO_NOISE_DB = 12;

    public constructor(
        private readonly encounterRepository: EncounterRepository,
        private readonly readingLoader: EncounterProsodyReadingLoader,
    ) {}

    public async loadHistory(
        encounter: Encounter,
        currentReading: EncounterProsodyMeasurement,
    ): Promise<readonly EncounterProsodyMeasurement[]> {
        const patientId = encounter.getPatientId();
        if (patientId === null) {
            return [];
        }
        if (
            !PatientHabitHistoryLoader.isComparableQuality(
                currentReading.signalToNoiseDb,
                currentReading.deviceModel,
            )
        ) {
            return [];
        }
        const candidates = await this.encounterRepository.findComparableHistory(
            patientId,
            encounter.getCreatedAt(),
            currentReading.deviceModel,
            PatientHabitHistoryLoader.MIN_COMPARABLE_SIGNAL_TO_NOISE_DB,
        );
        const comparableReadings: EncounterProsodyMeasurement[] = [];
        for (const candidate of candidates) {
            if (comparableReadings.length >= HabitStatus.MAX_ENCOUNTERS) {
                break;
            }
            const reading = await this.readingLoader.read(candidate);
            if (PatientHabitHistoryLoader.isComparable(reading, currentReading)) {
                comparableReadings.push(reading);
            }
        }

        return comparableReadings.reverse();
    }

    /** The device of the patient's most recent comparable encounter before this one, or '' when there is none. */
    public async loadHabitDeviceModel(encounter: Encounter): Promise<string> {
        const patientId = encounter.getPatientId();
        if (patientId === null) {
            return '';
        }

        return this.encounterRepository.findMostRecentComparableDeviceModel(
            patientId,
            encounter.getCreatedAt(),
            PatientHabitHistoryLoader.MIN_COMPARABLE_SIGNAL_TO_NOISE_DB,
        );
    }

    private static isComparableQuality(signalToNoiseDb: number | null, deviceModel: string): boolean {
        if (signalToNoiseDb === null || signalToNoiseDb < PatientHabitHistoryLoader.MIN_COMPARABLE_SIGNAL_TO_NOISE_DB) {
            return false;
        }

        return deviceModel !== '';
    }

    private static isComparable(
        candidate: EncounterProsodyMeasurement,
        current: EncounterProsodyMeasurement,
    ): boolean {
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
            candidate.nbPatientTurns >= PatientHabitHistoryLoader.MIN_PATIENT_TURNS ||
            candidate.spokenMs >= PatientHabitHistoryLoader.MIN_SPOKEN_MS;
        if (!hasEnoughSpeech) {
            return false;
        }

        return (
            candidate.nbVoicedPatientTurns / candidate.nbPatientTurns >=
            PatientHabitHistoryLoader.MIN_VOICED_TURN_RATIO
        );
    }
}

Container.register(
    PatientHabitHistoryLoader,
    () =>
        new PatientHabitHistoryLoader(
            Container.get(EncounterRepository),
            Container.get(EncounterProsodyReadingLoader),
        ),
);
