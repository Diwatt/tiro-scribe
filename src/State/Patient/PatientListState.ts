import type { Observable } from '@legendapp/state';
import { observable } from '@legendapp/state';
import { AppLogger } from '@/Core/AppLogger';
import { Container } from '@/Core/Container';
import type { Encounter } from '@/Entity';
import { EncounterRepository, PatientRepository, QueueItemRepository } from '@/Repository';
import { PatientFormatter, type PatientSummary } from '@/ViewData';

/**
 * PatientListState - the patients tab: every patient the diarization
 * recognised, newest encounter first, filtered by the search query.
 */
export class PatientListState {
    public readonly patients: Observable<PatientSummary[]> = observable<PatientSummary[]>([]);
    public readonly query: Observable<string> = observable('');

    public constructor(
        private readonly patientRepository: PatientRepository,
        private readonly encounterRepository: EncounterRepository,
        private readonly queueItemRepository: QueueItemRepository,
        private readonly patientFormatter: PatientFormatter,
        private readonly logger: AppLogger,
    ) {}

    /** The patients whose pseudonym contains the query, case-insensitive; all of them for a blank query. */
    public getVisiblePatients(): PatientSummary[] {
        const query = this.query.get().trim().toLocaleLowerCase();
        const patients = this.patients.get();
        if (query.length === 0) {
            return patients;
        }

        return patients.filter((patient) => patient.name.toLocaleLowerCase().includes(query));
    }

    public async load(): Promise<void> {
        try {
            const patients = await this.patientRepository.findAllInCreationOrder();
            const encountersByPatient = PatientListState.groupByPatient(
                await this.encounterRepository.findAttachedToPatient(),
            );
            const unfinishedEncounterIds = new Set(await this.queueItemRepository.findEncounterIdsWithUnfinishedWork());
            const creationRanks = PatientRepository.getCreationRanksOf(patients);
            const summaries = patients.map((patient) => {
                const encounters = encountersByPatient.get(patient.getUuid()) ?? [];
                const isAnalysing = encounters.some((encounter) => unfinishedEncounterIds.has(encounter.getUuid()));

                return this.patientFormatter.getSummaryOf(
                    patient.getUuid(),
                    creationRanks.get(patient.getUuid()) ?? 1,
                    encounters,
                    isAnalysing,
                    patient.getIsConfirmed(),
                    patient.getMemorableLabel(),
                );
            });
            summaries.sort(
                (first, second) =>
                    PatientListState.getLastEncounterAtOf(second.id, encountersByPatient) -
                    PatientListState.getLastEncounterAtOf(first.id, encountersByPatient),
            );
            this.patients.set(summaries);
        } catch (error: unknown) {
            const message = error instanceof Error ? error.message : String(error);
            this.logger.error('[PatientListState] load failed', { message });
        }
    }

    /** The last encounter's epoch milliseconds; 0 sorts a patient without encounters last. */
    private static getLastEncounterAtOf(patientUuid: string, encountersByPatient: Map<string, Encounter[]>): number {
        return encountersByPatient.get(patientUuid)?.[0]?.getCreatedAt().valueOf() ?? 0;
    }

    /** Encounters keyed by patient, keeping the newest-first order they arrive in. */
    private static groupByPatient(encountersNewestFirst: readonly Encounter[]): Map<string, Encounter[]> {
        const encountersByPatient = new Map<string, Encounter[]>();
        for (const encounter of encountersNewestFirst) {
            const patientUuid = encounter.getPatientId();
            if (patientUuid === null) {
                continue;
            }
            encountersByPatient.set(patientUuid, [...(encountersByPatient.get(patientUuid) ?? []), encounter]);
        }

        return encountersByPatient;
    }
}

Container.register(
    PatientListState,
    () =>
        new PatientListState(
            Container.get(PatientRepository),
            Container.get(EncounterRepository),
            Container.get(QueueItemRepository),
            Container.get(PatientFormatter),
            Container.get(AppLogger),
        ),
);
