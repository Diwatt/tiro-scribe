import type { Observable } from '@legendapp/state';
import { observable } from '@legendapp/state';
import dayjs from 'dayjs';
import { AppLogger } from '@/Core/AppLogger';
import { Container } from '@/Core/Container';
import type { Encounter } from '@/Entity';
import { PatientNotFoundException } from '@/Exception';
import { type Clock, SystemClock } from '@/Pipeline';
import { EncounterRepository, PatientRepository } from '@/Repository';
import { type EncounterRow, PatientFormatter } from '@/ViewData';
import { PatientSheetSnapshot } from './Value/PatientSheetSnapshot';

/**
 * PatientSheetState - one patient's sheet: pseudonym, encounter facts, the
 * last encounter put forward with its complete summary, and the earlier ones.
 * The note has no persistence yet, so the sheet never shows it.
 */
export class PatientSheetState {
    public readonly snapshot$: Observable<PatientSheetSnapshot> = observable(PatientSheetSnapshot.createLoading());

    public constructor(
        private readonly patientRepository: PatientRepository,
        private readonly encounterRepository: EncounterRepository,
        private readonly patientFormatter: PatientFormatter,
        private readonly clock: Clock,
        private readonly logger: AppLogger,
    ) {}

    public async load(patientUuid: string): Promise<void> {
        this.snapshot$.set(PatientSheetSnapshot.createLoading());
        try {
            const patients = await this.patientRepository.findAllInCreationOrder();
            const patient = patients.find((candidate) => candidate.getUuid() === patientUuid);
            if (patient === undefined) {
                throw new PatientNotFoundException(patientUuid);
            }
            const rank = PatientRepository.getCreationRanksOf(patients).get(patientUuid) ?? 1;
            const encounters = await this.encounterRepository.findByPatient(patientUuid);
            const [lastEncounter, ...previousEncounters] = encounters;
            const previous = await this.getRowsOf(previousEncounters);
            const lastSummary = lastEncounter === undefined ? '' : await this.getSummaryOf(lastEncounter.getUuid());
            this.snapshot$.set(
                new PatientSheetSnapshot(
                    this.patientFormatter.getDisplayNameOf(rank, patient.getMemorableLabel()),
                    encounters.length,
                    this.patientFormatter.getFactsOf(encounters),
                    lastEncounter?.getUuid() ?? null,
                    lastEncounter === undefined
                        ? ''
                        : this.patientFormatter.getAgoOf(lastEncounter.getCreatedAt(), dayjs(this.clock.now())),
                    lastEncounter === undefined ? '' : this.patientFormatter.getTitleOf(lastEncounter),
                    lastSummary,
                    previous,
                    false,
                    null,
                    patient.getIsConfirmed(),
                    patient.getMemorableLabel(),
                ),
            );
        } catch (error: unknown) {
            const message = error instanceof Error ? error.message : String(error);
            this.snapshot$.set(PatientSheetSnapshot.createFailed(message));
            this.logger.error('[PatientSheetState] load failed', { patientUuid, message });
        }
    }

    /** The last encounter's complete summary, empty while the summary is missing or still being written. */
    private async getSummaryOf(encounterUuid: string): Promise<string> {
        const summary = await this.encounterRepository.findEncounterSummary(encounterUuid);

        return summary?.isSummarized() ? summary.getText() : '';
    }

    /** The earlier encounters with the transcript's opening words, empty while a session waits for its passes. */
    private async getRowsOf(encounters: readonly Encounter[]): Promise<EncounterRow[]> {
        const rows: EncounterRow[] = [];
        for (const encounter of encounters) {
            const transcription = await this.encounterRepository.findTranscription(encounter);
            rows.push(this.patientFormatter.getRowOf(encounter, transcription?.getSpeechTurns()[0]?.text ?? ''));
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
            Container.get(PatientFormatter),
            Container.get(SystemClock),
            Container.get(AppLogger),
        ),
);
