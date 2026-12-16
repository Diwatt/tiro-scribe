import { Container } from '@/Core/Container';
import type { Encounter } from '@/Entity/Encounter';
import type { EncounterAcousticQuality } from '@/Entity/EncounterAcousticQuality';
import { EncounterAcousticQualityRepository } from '@/Repository/EncounterAcousticQualityRepository';
import { EncounterRepository } from '@/Repository/EncounterRepository';
import { EncounterProsodyReadingLoader } from '../Reading/EncounterProsodyReadingLoader';
import type { EncounterProsodyFacts } from '../Reading/Value/EncounterProsodyFacts';
import { HabitStatus } from './Value/HabitStatus';

/**
 * PatientProsodyBaselineLoader - comparable encounters strictly before the
 * current one: same model/DSP, enough speech, half voiced, comparable quality
 * (signalToNoiseDb >= 12, non-empty device model) on the SAME device model. Up to ten,
 * oldest first: the habit arms at five and refines to ten.
 */
export class PatientProsodyBaselineLoader {
    public static readonly MIN_PATIENT_TURNS = 10;
    public static readonly MIN_SPOKEN_MS = 180_000;
    public static readonly MIN_VOICED_TURN_RATIO = 0.5;
    /** Below this speech-over-noise ratio an encounter is not comparable. */
    public static readonly MIN_COMPARABLE_SIGNAL_TO_NOISE_DB = 12;

    public constructor(
        private readonly encounterRepository: EncounterRepository,
        private readonly readingLoader: EncounterProsodyReadingLoader,
        private readonly acousticQualityRepository: EncounterAcousticQualityRepository,
    ) {}

    public async loadBefore(
        encounter: Encounter,
        currentReading: EncounterProsodyFacts,
    ): Promise<readonly EncounterProsodyFacts[]> {
        const patientId = encounter.getPatientId();
        if (patientId === null) {
            return [];
        }
        const currentQuality = await this.acousticQualityRepository.findByEncounter(encounter.getUuid());
        if (currentQuality === null || !PatientProsodyBaselineLoader.isComparableQuality(currentQuality)) {
            return [];
        }
        const deviceModel = currentQuality.getDeviceModel();
        const candidates = (await this.encounterRepository.findByPatient(patientId)).filter((candidate) =>
            PatientProsodyBaselineLoader.isStrictlyBefore(encounter, candidate),
        );
        const comparableReadings: EncounterProsodyFacts[] = [];
        for (const candidate of candidates) {
            if (comparableReadings.length >= HabitStatus.MAX_ENCOUNTERS) {
                break;
            }
            const candidateQuality = await this.acousticQualityRepository.findByEncounter(candidate.getUuid());
            if (
                candidateQuality === null ||
                !PatientProsodyBaselineLoader.isComparableQuality(candidateQuality) ||
                candidateQuality.getDeviceModel() !== deviceModel
            ) {
                continue;
            }
            const reading = await this.readingLoader.read(candidate);
            if (PatientProsodyBaselineLoader.isComparable(reading, currentReading)) {
                comparableReadings.push(reading);
            }
        }

        return comparableReadings.reverse();
    }

    private static isComparableQuality(quality: EncounterAcousticQuality): boolean {
        const signalToNoiseDb = quality.getSignalToNoiseDb();
        if (signalToNoiseDb === null || signalToNoiseDb < PatientProsodyBaselineLoader.MIN_COMPARABLE_SIGNAL_TO_NOISE_DB) {
            return false;
        }

        return quality.getDeviceModel() !== '';
    }

    private static isComparable(candidate: EncounterProsodyFacts, current: EncounterProsodyFacts): boolean {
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
            Container.get(EncounterAcousticQualityRepository),
        ),
);
