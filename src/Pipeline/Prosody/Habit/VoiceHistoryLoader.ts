import { Container } from '@/Core/Container';
import type { Encounter } from '@/Entity/Encounter';
import { EncounterRepository } from '@/Repository/EncounterRepository';
import type { ProsodyMeasureKind } from '../Measure/Value/ProsodyMeasureKind';
import { EncounterProsodyMeasurementLoader } from '../Reading/EncounterProsodyMeasurementLoader';
import type { EncounterProsodyMeasurement } from '../Reading/Value/EncounterProsodyMeasurement';
import { EncounterComparability } from './EncounterComparability';
import { MeasureHabitComparator } from './MeasureHabitComparator';
import { PatientHabitHistoryLoader } from './PatientHabitHistoryLoader';
import { EncounterComparabilityIssue } from './Value/EncounterComparabilityIssue';
import type { HabitRange } from './Value/HabitRange';
import { HabitStatus } from './Value/HabitStatus';
import { VoiceHistory } from './Value/VoiceHistory';
import { VoiceHistoryEntry } from './Value/VoiceHistoryEntry';
import type { VoiceHistoryPoint } from './Value/VoiceHistoryPoint';
import { VoiceHistorySeries } from './Value/VoiceHistorySeries';

/**
 * VoiceHistoryLoader - the full chronological voice series of a patient up to
 * a reference encounter: one point per encounter and measure, excluded
 * encounters with their reason, and the same habit band the analysis computes.
 */
export class VoiceHistoryLoader {
    public constructor(
        private readonly encounterRepository: EncounterRepository,
        private readonly measurementLoader: EncounterProsodyMeasurementLoader,
        private readonly comparability: EncounterComparability,
        private readonly measureComparator: MeasureHabitComparator,
        private readonly habitHistoryLoader: PatientHabitHistoryLoader,
    ) {}

    public async load(encounter: Encounter, kinds: readonly ProsodyMeasureKind[]): Promise<VoiceHistory> {
        const currentReading = await this.measurementLoader.load(encounter);
        const previous = await this.habitHistoryLoader.load(encounter, currentReading);
        const status = new HabitStatus(
            previous.length,
            currentReading.getSpokenMinutes(),
            currentReading.turnCoverage.hasSufficientVoicedCoverage,
        );
        const habitDeviceModel =
            previous.length > 0 ? currentReading.provenance.deviceModel : await this.habitHistoryLoader.loadHabitDeviceModel(encounter);
        const entries = await this.getEntries(encounter, currentReading, habitDeviceModel);
        const series = new Map<ProsodyMeasureKind, VoiceHistorySeries>();
        for (const kind of kinds) {
            series.set(
                kind,
                new VoiceHistorySeries(
                    kind,
                    this.getPoints(kind, entries),
                    this.getBand(kind, previous, currentReading, status),
                ),
            );
        }

        return new VoiceHistory(series, status, encounter.getUuid());
    }

    private getBand(
        kind: ProsodyMeasureKind,
        previous: readonly EncounterProsodyMeasurement[],
        currentReading: EncounterProsodyMeasurement,
        status: HabitStatus,
    ): HabitRange | null {
        if (!status.hasHabit()) {
            return null;
        }

        return this.measureComparator.compare(kind, currentReading.getValue(kind) ?? 0, previous, status).habit;
    }

    private async getEntries(
        encounter: Encounter,
        currentReading: EncounterProsodyMeasurement,
        habitDeviceModel: string,
    ): Promise<VoiceHistoryEntry[]> {
        const encounters = await this.getEncountersUpTo(encounter);
        const entries: VoiceHistoryEntry[] = [];
        for (const candidate of encounters) {
            const isCurrentEncounter = candidate.getUuid() === encounter.getUuid();
            const reading = isCurrentEncounter ? currentReading : await this.measurementLoader.load(candidate);
            const exclusionReason = this.getExclusionReason(reading, currentReading, isCurrentEncounter, habitDeviceModel);
            entries.push(
                new VoiceHistoryEntry(
                    candidate.getUuid(),
                    candidate.getCreatedAt(),
                    reading,
                    isCurrentEncounter,
                    exclusionReason,
                ),
            );
        }

        return entries;
    }

    private getExclusionReason(
        reading: EncounterProsodyMeasurement,
        currentReading: EncounterProsodyMeasurement,
        isCurrent: boolean,
        habitDeviceModel: string,
    ): EncounterComparabilityIssue | null {
        if (isCurrent) {
            return this.comparability.getIssues(reading, habitDeviceModel)[0] ?? null;
        }
        if (reading.provenance.modelVersion !== currentReading.provenance.modelVersion) {
            return EncounterComparabilityIssue.OutdatedMeasures;
        }

        return this.comparability.getIssues(reading, currentReading.provenance.deviceModel)[0] ?? null;
    }

    private getPoints(kind: ProsodyMeasureKind, entries: readonly VoiceHistoryEntry[]): VoiceHistoryPoint[] {
        return entries.map((entry) => entry.getPoint(kind));
    }

    private async getEncountersUpTo(encounter: Encounter): Promise<Encounter[]> {
        const patientId = encounter.getPatientId();
        if (patientId === null) {
            return [];
        }
        const encounters = await this.encounterRepository.findByPatient(patientId);
        const limit = encounter.getCreatedAt().valueOf();

        return encounters
            .filter((candidate) => candidate.getCreatedAt().valueOf() <= limit)
            .sort((first, second) => first.getCreatedAt().valueOf() - second.getCreatedAt().valueOf());
    }
}

Container.register(
    VoiceHistoryLoader,
    () =>
        new VoiceHistoryLoader(
            Container.get(EncounterRepository),
            Container.get(EncounterProsodyMeasurementLoader),
            Container.get(EncounterComparability),
            Container.get(MeasureHabitComparator),
            Container.get(PatientHabitHistoryLoader),
        ),
);
