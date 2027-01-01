import type { Observable } from '@legendapp/state';
import { observable } from '@legendapp/state';
import { AppLogger } from '@/Core/AppLogger';
import { Container } from '@/Core/Container';
import type { Encounter } from '@/Entity';
import { ErrorMessage } from '@/Exception';
import { EncounterRepository, PatientRepository, QueueItemRepository } from '@/Repository';
import { PatientConfirmationReader } from '@/Service/PatientConfirmationReader';
import { PatientIdentityReader } from '@/Service/PatientIdentityReader';
import type { PatientPreviewView } from '@/ViewModel/Patient/Value/PatientPreviewView';
import { PatientFormatter } from '@/ViewModel/Wording/PatientFormatter';

/**
 * PatientListState - the patients tab: every patient the diarization
 * recognised, newest encounter first, filtered by the search query.
 */
export class PatientListState {
    public readonly patients$: Observable<PatientPreviewView[]> = observable<PatientPreviewView[]>([]);
    public readonly query$: Observable<string> = observable('');

    public constructor(
        private readonly patientRepository: PatientRepository,
        private readonly encounterRepository: EncounterRepository,
        private readonly queueItemRepository: QueueItemRepository,
        private readonly identityReader: PatientIdentityReader,
        private readonly confirmationReader: PatientConfirmationReader,
        private readonly patientFormatter: PatientFormatter,
        private readonly logger: AppLogger,
    ) {}

    /** The patients whose pseudonym contains the query, case-insensitive; all of them for a blank query. */
    public getVisiblePatients(): PatientPreviewView[] {
        const query = this.query$.get().trim().toLocaleLowerCase();
        const patients = this.patients$.get();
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
            const identities = this.identityReader.readAll(patients);
            const summaries = patients.map((patient) => {
                const encounters = encountersByPatient.get(patient.getUuid()) ?? [];
                const isAnalysing = encounters.some((encounter) => unfinishedEncounterIds.has(encounter.getUuid()));

                return this.patientFormatter.getSummary(
                    patient.getUuid(),
                    identities.get(patient.getUuid()) ?? null,
                    encounters,
                    isAnalysing,
                    this.confirmationReader.isAwaitingConfirmation(patient, encounters),
                );
            });
            summaries.sort(
                (first, second) =>
                    PatientListState.getLastEncounterAt(second.id, encountersByPatient) -
                    PatientListState.getLastEncounterAt(first.id, encountersByPatient),
            );
            this.patients$.set(summaries);
        } catch (error: unknown) {
            const message = ErrorMessage.describe(error);
            this.logger.error('[PatientListState] load failed', { message });
        }
    }

    /** The last encounter's epoch milliseconds; 0 sorts a patient without encounters last. */
    private static getLastEncounterAt(patientUuid: string, encountersByPatient: Map<string, Encounter[]>): number {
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
            Container.get(PatientIdentityReader),
            Container.get(PatientConfirmationReader),
            Container.get(PatientFormatter),
            Container.get(AppLogger),
        ),
);
