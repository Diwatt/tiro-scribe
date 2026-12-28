import { AppLogger } from '@/Core/AppLogger';
import { Container } from '@/Core/Container';
import type { Encounter, EncounterSummary, Patient } from '@/Entity';
import { EncounterRepository, PatientRepository } from '@/Repository';
import { EncounterPreviewFormatter, EncounterSummaryFormatter, PatientFormatter } from '@/ViewData';
import { HomeSubjectPrompt } from './Value/HomeSubjectPrompt';
import { HomeSubjectPromptKind } from './Value/HomeSubjectPromptKind';

/**
 * HomeSubjectPromptLoader - reads the one subject card the home shows above
 * its recent list: the latest provisional voice waiting for confirmation, or
 * else the first subject of the app once its first summary is complete.
 */
export class HomeSubjectPromptLoader {
    public constructor(
        private readonly encounterRepository: EncounterRepository,
        private readonly patientRepository: PatientRepository,
        private readonly previewFormatter: EncounterPreviewFormatter,
        private readonly patientFormatter: PatientFormatter,
        private readonly logger: AppLogger,
    ) {}

    /** The home prompt, or null when no subject waits for the user. */
    public async load(): Promise<HomeSubjectPrompt | null> {
        try {
            const patients = await this.patientRepository.findAllInCreationOrder();
            const ranks = PatientRepository.getCreationRanks(patients);
            const provisional = await this.getProvisionalPrompt(patients, ranks);
            if (provisional !== null) {
                return provisional;
            }

            return await this.getFirstNamePrompt(patients);
        } catch (error: unknown) {
            this.logger.error('[HomeSubjectPromptLoader] load failed', {
                message: error instanceof Error ? error.message : String(error),
            });

            return null;
        }
    }

    /** The newest encounter attached to a provisional patient, with its optional closest confirmed subject. */
    private async getProvisionalPrompt(
        patients: readonly Patient[],
        ranks: ReadonlyMap<string, number>,
    ): Promise<HomeSubjectPrompt | null> {
        const patientsById = new Map(patients.map((patient) => [patient.getUuid(), patient]));
        for (const encounter of await this.encounterRepository.findAllNewestFirst()) {
            const patientId = encounter.getPatientId();
            const patient = patientId === null ? undefined : patientsById.get(patientId);
            if (patient === undefined || patient.getIsConfirmed()) {
                continue;
            }
            const excerpt = await this.getOpeningLine(encounter);

            return new HomeSubjectPrompt(
                HomeSubjectPromptKind.NewVoice,
                encounter.getUuid(),
                this.previewFormatter.getPreviewDate(encounter.getCreatedAt()),
                excerpt,
                this.getClosestName(encounter, patientId, patientsById, ranks),
            );
        }

        return null;
    }

    private getClosestName(
        encounter: Encounter,
        provisionalId: string | null,
        patientsById: ReadonlyMap<string, Patient>,
        ranks: ReadonlyMap<string, number>,
    ): string | null {
        const suggestedId = encounter.getSuggestedPatientId();
        if (suggestedId === null || suggestedId === provisionalId) {
            return null;
        }
        const suggested = patientsById.get(suggestedId);
        if (suggested === undefined || !suggested.getIsConfirmed()) {
            return null;
        }
        const rank = ranks.get(suggestedId);
        if (rank === undefined) {
            return null;
        }

        return this.patientFormatter.getDisplayName(rank, suggested.getMemorableLabel());
    }

    /** The first subject of the app, once its first summary is complete and it has no label yet. */
    private async getFirstNamePrompt(patients: readonly Patient[]): Promise<HomeSubjectPrompt | null> {
        const firstPatient = patients.find((patient) => patient.getIsConfirmed());
        if (firstPatient === undefined || (firstPatient.getMemorableLabel() ?? '') !== '') {
            return null;
        }
        const encounters = await this.encounterRepository.findByPatient(firstPatient.getUuid());
        const firstEncounter = encounters[encounters.length - 1];
        if (firstEncounter === undefined) {
            return null;
        }
        const summary = await this.encounterRepository.findEncounterSummary(firstEncounter.getUuid());
        if (summary === null || !summary.isSummarized()) {
            return null;
        }
        const excerpt = this.getSummaryFirstLine(summary);

        return new HomeSubjectPrompt(
            HomeSubjectPromptKind.FirstName,
            firstEncounter.getUuid(),
            this.previewFormatter.getPreviewDate(firstEncounter.getCreatedAt()),
            excerpt,
        );
    }

    /** First line of the complete mini summary, else the transcript's opening words. */
    private async getOpeningLine(encounter: Encounter): Promise<string> {
        const summary = await this.encounterRepository.findEncounterSummary(encounter.getUuid());
        if (summary?.isSummarized()) {
            const line = this.getSummaryFirstLine(summary);
            if (line !== '') {
                return line;
            }
        }
        const transcription = await this.encounterRepository.findTranscription(encounter);

        return transcription?.getSpeechTurns()[0]?.text ?? '';
    }

    private getSummaryFirstLine(summary: EncounterSummary): string {
        const paragraphs = EncounterSummaryFormatter.fromSummary(summary).paragraphs;
        const firstParagraph = paragraphs[0];
        if (firstParagraph === undefined) {
            return '';
        }

        return firstParagraph.split('\n')[0]?.trim() ?? '';
    }
}

Container.register(
    HomeSubjectPromptLoader,
    () =>
        new HomeSubjectPromptLoader(
            Container.get(EncounterRepository),
            Container.get(PatientRepository),
            Container.get(EncounterPreviewFormatter),
            Container.get(PatientFormatter),
            Container.get(AppLogger),
        ),
);
