import { AppLogger } from '@/Core/AppLogger';
import { Container } from '@/Core/Container';
import type { Encounter, EncounterSummary, Patient } from '@/Entity';
import { ErrorMessage } from '@/Exception';
import { EncounterRepository, PatientRepository } from '@/Repository';
import { PatientConfirmationReader } from '@/Service/PatientConfirmationReader';
import { HomePatientCardKind } from './Value/HomePatientCardKind';
import { LoadedHomePatientCard } from './Value/LoadedHomePatientCard';

/**
 * HomePatientCardLoader - reads the one subject card the home shows above
 * its recent list: the latest provisional voice waiting for confirmation, or
 * else the most recently seen confirmed subject that still has no name.
 */
export class HomePatientCardLoader {
    public constructor(
        private readonly encounterRepository: EncounterRepository,
        private readonly patientRepository: PatientRepository,
        private readonly confirmationReader: PatientConfirmationReader,
        private readonly logger: AppLogger,
    ) {}

    /** The home subject card, or null when no subject waits for the user. */
    public async load(): Promise<LoadedHomePatientCard | null> {
        try {
            const patients = await this.patientRepository.findAllInCreationOrder();
            const provisional = await this.getProvisionalCard(patients);
            if (provisional !== null) {
                return provisional;
            }

            return await this.getUnnamedPatientCard(patients);
        } catch (error: unknown) {
            this.logger.error('[HomePatientCardLoader] load failed', {
                message: ErrorMessage.describe(error),
            });

            return null;
        }
    }

    /** The newest encounter attached to a provisional patient, with its optional closest confirmed subject. */
    private async getProvisionalCard(patients: readonly Patient[]): Promise<LoadedHomePatientCard | null> {
        const patientsById = new Map(patients.map((patient) => [patient.getUuid(), patient]));
        for (const encounter of await this.encounterRepository.findAllNewestFirst()) {
            const patientId = encounter.getPatientId();
            const patient = patientId === null ? undefined : patientsById.get(patientId);
            if (patientId === null || patient === undefined) {
                continue;
            }
            if (!(await this.confirmationReader.isVoiceConfirmationNeeded(patient))) {
                continue;
            }
            const closest = await this.confirmationReader.findClosestConfirmedPatient(
                await this.getSuggestedEncounter(encounter, patientId),
                patientId,
            );

            return new LoadedHomePatientCard(
                HomePatientCardKind.NewVoice,
                encounter,
                await this.getOpeningLine(encounter),
                closest,
            );
        }

        return null;
    }

    /** The encounter carrying the suggestion, the newest one when none does: a
     * provisional subject may group several sessions. */
    private async getSuggestedEncounter(encounter: Encounter, patientId: string): Promise<Encounter> {
        if (encounter.getSuggestedPatientId() !== null) {
            return encounter;
        }
        const encounters = await this.encounterRepository.findByPatient(patientId);

        return encounters.find((candidate) => candidate.getSuggestedPatientId() !== null) ?? encounter;
    }

    /** The confirmed subject without a label whose newest encounter is the most
     * recent: it stays namable until an explicit name is chosen. */
    private async getUnnamedPatientCard(patients: readonly Patient[]): Promise<LoadedHomePatientCard | null> {
        let chosenEncounter: Encounter | null = null;
        for (const patient of patients) {
            if (!patient.getIsConfirmed() || (patient.getMemorableLabel() ?? '') !== '') {
                continue;
            }
            const newest = (await this.encounterRepository.findByPatient(patient.getUuid()))[0];
            if (newest === undefined) {
                continue;
            }
            if (chosenEncounter === null || newest.getCreatedAt().valueOf() > chosenEncounter.getCreatedAt().valueOf()) {
                chosenEncounter = newest;
            }
        }
        if (chosenEncounter === null) {
            return null;
        }

        return new LoadedHomePatientCard(
            HomePatientCardKind.FirstName,
            chosenEncounter,
            await this.getOpeningLine(chosenEncounter),
            null,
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

        return transcription?.getOpeningWords() ?? '';
    }

    private getSummaryFirstLine(summary: EncounterSummary): string {
        const firstParagraph = summary.getParagraphs()[0];
        if (firstParagraph === undefined) {
            return '';
        }

        return firstParagraph.split('\n')[0]?.trim() ?? '';
    }
}

Container.register(
    HomePatientCardLoader,
    () =>
        new HomePatientCardLoader(
            Container.get(EncounterRepository),
            Container.get(PatientRepository),
            Container.get(PatientConfirmationReader),
            Container.get(AppLogger),
        ),
);
