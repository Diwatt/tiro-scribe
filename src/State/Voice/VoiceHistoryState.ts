import type { Observable } from '@legendapp/state';
import { observable } from '@legendapp/state';
import { AppLogger } from '@/Core/AppLogger';
import { Container } from '@/Core/Container';
import type { Encounter } from '@/Entity';
import { PatientNotFoundException } from '@/Exception';
import {
    HabitStatus,
    ProsodyMeasure,
    ProsodyMeasureKind,
    VoiceHistory,
    VoiceHistoryLoader,
} from '@/Pipeline';
import { EncounterRepository } from '@/Repository/EncounterRepository';
import { PatientRepository } from '@/Repository/PatientRepository';
import { PatientFormatter, VoiceHistoryFormatter, type VoiceHistoryView } from '@/ViewData';
import { VoiceHistorySnapshot } from './Value/VoiceHistorySnapshot';

/**
 * VoiceHistoryState - the "voice over time" screen of one patient: the
 * reference encounter (the one the screen was opened from, or the latest)
 * anchors the series and the habit band; the measure selection is view state.
 */
export class VoiceHistoryState {
    public readonly snapshot$: Observable<VoiceHistorySnapshot> = observable(VoiceHistorySnapshot.createLoading());
    public readonly selectedKind$: Observable<ProsodyMeasureKind> = observable(ProsodyMeasureKind.MedianPitch);

    public constructor(
        private readonly logger: AppLogger,
        private readonly patientRepository: PatientRepository,
        private readonly encounterRepository: EncounterRepository,
        private readonly voiceHistoryLoader: VoiceHistoryLoader,
        private readonly patientFormatter: PatientFormatter,
        private readonly voiceHistoryFormatter: VoiceHistoryFormatter,
    ) {}

    public async load(patientUuid: string, referenceEncounterUuid?: string): Promise<void> {
        this.snapshot$.set(VoiceHistorySnapshot.createLoading());
        try {
            const view = await this.getViewOf(patientUuid, referenceEncounterUuid);
            this.snapshot$.set(new VoiceHistorySnapshot(view, false, null));
        } catch (error: unknown) {
            this.publishFailure(patientUuid, error);
        }
    }

    public select(kind: ProsodyMeasureKind): void {
        this.selectedKind$.set(kind);
    }

    private async getViewOf(patientUuid: string, referenceEncounterUuid?: string): Promise<VoiceHistoryView> {
        const patientName = await this.getPatientNameOf(patientUuid);
        const history = await this.getHistoryOf(patientUuid, referenceEncounterUuid);

        return this.voiceHistoryFormatter.getViewOf(patientName, history);
    }

    private async getHistoryOf(patientUuid: string, referenceEncounterUuid?: string): Promise<VoiceHistory> {
        const encounters = await this.encounterRepository.findByPatient(patientUuid);
        const reference = VoiceHistoryState.getReferenceOf(encounters, referenceEncounterUuid);
        if (reference === null) {
            return new VoiceHistory(new Map(), new HabitStatus(0, 0, false), '');
        }

        return this.voiceHistoryLoader.load(reference, ProsodyMeasure.HABIT_MONITORED_MEASURES);
    }

    private async getPatientNameOf(patientUuid: string): Promise<string> {
        const patients = await this.patientRepository.findAllInCreationOrder();
        const patient = patients.find((candidate) => candidate.getUuid() === patientUuid);
        if (patient === undefined) {
            throw new PatientNotFoundException(patientUuid);
        }
        const rank = PatientRepository.getCreationRanksOf(patients).get(patientUuid) ?? 1;

        return this.patientFormatter.getDisplayNameOf(rank, patient.getMemorableLabel());
    }

    private static getReferenceOf(encounters: readonly Encounter[], encounterUuid?: string): Encounter | null {
        if (encounters.length === 0) {
            return null;
        }
        if (encounterUuid === undefined) {
            return encounters[0] ?? null;
        }

        return encounters.find((encounter) => encounter.getUuid() === encounterUuid) ?? encounters[0] ?? null;
    }

    private publishFailure(patientUuid: string, error: unknown): void {
        const message = error instanceof Error ? error.message : String(error);
        this.snapshot$.set(VoiceHistorySnapshot.createFailed(message));
        this.logger.error('[VoiceHistoryState] load failed', { patientUuid, message });
    }
}

Container.register(
    VoiceHistoryState,
    () =>
        new VoiceHistoryState(
            Container.get(AppLogger),
            Container.get(PatientRepository),
            Container.get(EncounterRepository),
            Container.get(VoiceHistoryLoader),
            Container.get(PatientFormatter),
            Container.get(VoiceHistoryFormatter),
        ),
);
