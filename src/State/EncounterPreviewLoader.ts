import { Container } from '@/Core/Container';
import type { Encounter } from '@/Entity';
import { EncounterRepository, PatientRepository } from '@/Repository';
import { type EncounterPreview, EncounterScreenDisplay } from '@/Screen/Display';

/**
 * EncounterPreviewLoader - reads encounters into the home's preview rows: the
 * patient's creation rank names the subject and the first transcript turn
 * gives the excerpt; no patient keeps the generic subject label.
 */
export class EncounterPreviewLoader {
    public constructor(
        private readonly encounterRepository: EncounterRepository,
        private readonly patientRepository: PatientRepository,
        private readonly screenDisplay: EncounterScreenDisplay,
    ) {}

    public async loadAll(): Promise<EncounterPreview[]> {
        return this.buildPreviews(await this.encounterRepository.findAllNewestFirst());
    }

    public async loadRecent(limit: number): Promise<EncounterPreview[]> {
        return this.buildPreviews(await this.encounterRepository.findRecent(limit));
    }

    private async buildPreviews(encounters: readonly Encounter[]): Promise<EncounterPreview[]> {
        const patientRanks = await this.getPatientRanksOf();
        const previews: EncounterPreview[] = [];
        for (const encounter of encounters) {
            const transcription = await this.encounterRepository.findTranscription(encounter);
            const excerpt = transcription?.getSpeechTurns()[0]?.text ?? '';
            const patientId = encounter.getPatientId();
            const patientRank = patientId === null ? null : (patientRanks.get(patientId) ?? null);
            previews.push(
                this.screenDisplay.getPreviewOf(encounter.getUuid(), encounter.getCreatedAt(), excerpt, patientRank),
            );
        }

        return previews;
    }

    private async getPatientRanksOf(): Promise<Map<string, number>> {
        const patients = await this.patientRepository.findAllInCreationOrder();

        return new Map(patients.map((patient, index) => [patient.getUuid(), index + 1]));
    }
}

Container.register(
    EncounterPreviewLoader,
    () =>
        new EncounterPreviewLoader(
            Container.get(EncounterRepository),
            Container.get(PatientRepository),
            Container.get(EncounterScreenDisplay),
        ),
);
