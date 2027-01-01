import { Container } from '@/Core/Container';
import type { Encounter } from '@/Entity/Encounter';
import { EncounterRepository } from '@/Repository/EncounterRepository';
import { EncounterProsodyMeasurementLoader } from '../Reading/EncounterProsodyMeasurementLoader';
import type { EncounterProsodyMeasurement } from '../Reading/Value/EncounterProsodyMeasurement';
import { EncounterComparability } from './EncounterComparability';
import { HabitStatus } from './Value/HabitStatus';

/**
 * PatientHabitHistoryLoader - the comparable history before the current
 * encounter: the repository query (patient, date, device, SNR floor) is
 * EncounterRepository's, the comparability rule is EncounterComparability's.
 */
export class PatientHabitHistoryLoader {
    public constructor(
        private readonly encounterRepository: EncounterRepository,
        private readonly measurementLoader: EncounterProsodyMeasurementLoader,
        private readonly comparability: EncounterComparability,
    ) {}

    public async load(
        encounter: Encounter,
        currentReading: EncounterProsodyMeasurement,
    ): Promise<readonly EncounterProsodyMeasurement[]> {
        const patientId = encounter.getPatientId();
        if (patientId === null) {
            return [];
        }
        if (this.comparability.getIssues(currentReading, '').length > 0) {
            return [];
        }
        const candidates = await this.encounterRepository.findComparableHistory(
            patientId,
            encounter.getCreatedAt(),
            currentReading.provenance.deviceModel,
            EncounterComparability.MIN_SIGNAL_TO_NOISE_DB,
        );
        const comparableReadings: EncounterProsodyMeasurement[] = [];
        for (const candidate of candidates) {
            if (comparableReadings.length >= HabitStatus.MAX_ENCOUNTERS) {
                break;
            }
            const reading = await this.measurementLoader.load(candidate);
            if (this.comparability.isComparable(reading, currentReading)) {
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
            EncounterComparability.MIN_SIGNAL_TO_NOISE_DB,
        );
    }
}

Container.register(
    PatientHabitHistoryLoader,
    () =>
        new PatientHabitHistoryLoader(
            Container.get(EncounterRepository),
            Container.get(EncounterProsodyMeasurementLoader),
            Container.get(EncounterComparability),
        ),
);
