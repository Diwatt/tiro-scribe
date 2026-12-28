import { Container } from '@/Core/Container';
import type { Encounter } from '@/Entity';
import { EncounterRepository, PatientRepository } from '@/Repository';
import { type EncounterPreview, EncounterPreviewFormatter, EncounterPreviewSource } from '@/ViewData';

/**
 * EncounterPreviewLoader - reads encounters into the home's preview rows: the
 * subject's memorable label or creation rank names it (its uuid keys the colour),
 * and the first transcript turn gives the excerpt; no patient keeps the generic
 * subject label.
 */
export class EncounterPreviewLoader {
    public constructor(
        private readonly encounterRepository: EncounterRepository,
        private readonly patientRepository: PatientRepository,
        private readonly previewFormatter: EncounterPreviewFormatter,
    ) {}

    public async loadAll(): Promise<EncounterPreview[]> {
        return this.buildPreviews(await this.encounterRepository.findAllNewestFirst());
    }

    public async loadRecent(limit: number): Promise<EncounterPreview[]> {
        return this.buildPreviews(await this.encounterRepository.findRecent(limit));
    }

    private async buildPreviews(encounters: readonly Encounter[]): Promise<EncounterPreview[]> {
        const patients = await this.patientRepository.findAllInCreationOrder();
        const patientRanks = PatientRepository.getCreationRanks(patients);
        const patientsById = new Map(patients.map((patient) => [patient.getUuid(), patient]));
        const previews: EncounterPreview[] = [];
        for (const encounter of encounters) {
            const transcription = await this.encounterRepository.findTranscription(encounter);
            const excerpt = transcription?.getSpeechTurns()[0]?.text ?? '';
            const patientId = encounter.getPatientId();
            const patient = patientId === null ? undefined : patientsById.get(patientId);
            const source = new EncounterPreviewSource(
                encounter.getUuid(),
                encounter.getCreatedAt(),
                excerpt,
                patient === undefined ? null : (patientRanks.get(patient.getUuid()) ?? null),
                patient?.getMemorableLabel() ?? null,
                patientId,
            );
            previews.push(this.previewFormatter.getPreview(source));
        }

        return previews;
    }
}

Container.register(
    EncounterPreviewLoader,
    () =>
        new EncounterPreviewLoader(
            Container.get(EncounterRepository),
            Container.get(PatientRepository),
            Container.get(EncounterPreviewFormatter),
        ),
);
