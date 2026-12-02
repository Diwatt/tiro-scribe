import type { Observable } from '@legendapp/state';
import { observable } from '@legendapp/state';
import dayjs from 'dayjs';
import { AppLogger } from '@/Core/AppLogger';
import { Container } from '@/Core/Container';
import type { Encounter } from '@/Entity';
import { PatientNotFoundException } from '@/Exception';
import { type Clock, SystemClock } from '@/Pipeline';
import { EncounterRepository, PatientRepository } from '@/Repository';
import { type EncounterRow, PatientDisplay } from '@/Screen/Display';
import { PatientSheetSnapshot } from './PatientSheetSnapshot';

/**
 * PatientSheetState - one patient's sheet: pseudonym, encounter facts, the
 * last encounter put forward and the earlier ones. Summary and note have no
 * persistence yet, so the sheet never shows them.
 */
export class PatientSheetState {
    public readonly snapshot$: Observable<PatientSheetSnapshot> = observable(PatientSheetSnapshot.createLoading());

    public constructor(
        private readonly patientRepository: PatientRepository,
        private readonly encounterRepository: EncounterRepository,
        private readonly patientDisplay: PatientDisplay,
        private readonly clock: Clock,
        private readonly logger: AppLogger,
    ) {}

    public async load(patientUuid: string): Promise<void> {
        this.snapshot$.set(PatientSheetSnapshot.createLoading());
        try {
            const patients = await this.patientRepository.findAllInCreationOrder();
            const rank = patients.findIndex((patient) => patient.getUuid() === patientUuid) + 1;
            if (rank === 0) {
                throw new PatientNotFoundException(patientUuid);
            }
            const encounters = await this.encounterRepository.findByPatient(patientUuid);
            const [lastEncounter, ...previousEncounters] = encounters;
            this.snapshot$.set(
                new PatientSheetSnapshot(
                    this.patientDisplay.getPseudonymOf(rank),
                    encounters.length,
                    this.patientDisplay.getFactsOf(encounters),
                    lastEncounter?.getUuid() ?? null,
                    lastEncounter === undefined
                        ? ''
                        : this.patientDisplay.getAgoOf(lastEncounter.getCreatedAt(), dayjs(this.clock.now())),
                    lastEncounter === undefined ? '' : this.patientDisplay.getTitleOf(lastEncounter),
                    await this.getRowsOf(previousEncounters),
                ),
            );
        } catch (error: unknown) {
            const message = error instanceof Error ? error.message : String(error);
            this.snapshot$.set(PatientSheetSnapshot.createFailed(message));
            this.logger.error('[PatientSheetState] load failed', { patientUuid, message });
        }
    }

    /** The earlier encounters with the transcript's opening words, empty while a session waits for its passes. */
    private async getRowsOf(encounters: readonly Encounter[]): Promise<EncounterRow[]> {
        const rows: EncounterRow[] = [];
        for (const encounter of encounters) {
            const transcription = await this.encounterRepository.findTranscriptionOf(encounter);
            rows.push(this.patientDisplay.getRowOf(encounter, transcription?.getSpeechTurns()[0]?.text ?? ''));
        }

        return rows;
    }
}

Container.register(
    PatientSheetState,
    () =>
        new PatientSheetState(
            Container.get(PatientRepository),
            Container.get(EncounterRepository),
            Container.get(PatientDisplay),
            Container.get(SystemClock),
            Container.get(AppLogger),
        ),
);
