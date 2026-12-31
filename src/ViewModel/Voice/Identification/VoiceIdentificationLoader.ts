import { Container } from '@/Core/Container';
import type { Encounter, EncounterSummary } from '@/Entity';
import { EncounterRepository, PatientRepository } from '@/Repository';
import { PatientConfirmationReader } from '@/Service/PatientConfirmationReader';
import { PatientIdentityReader } from '@/Service/PatientIdentityReader';
import { LoadedVoiceIdentification } from './Value/LoadedVoiceIdentification';

/**
 * VoiceIdentificationLoader - reads what the voice identification screen
 * needs for one encounter: the encounter, its subject, the summary paragraphs
 * and the optional closest confirmed subject. A missing encounter, a
 * subjectless encounter or an already named confirmed subject resolves to
 * null: no identification is needed.
 */
export class VoiceIdentificationLoader {
    public constructor(
        private readonly encounterRepository: EncounterRepository,
        private readonly patientRepository: PatientRepository,
        private readonly identityReader: PatientIdentityReader,
        private readonly confirmationReader: PatientConfirmationReader,
    ) {}

    public async load(encounterUuid: string): Promise<LoadedVoiceIdentification | null> {
        const encounter = await this.encounterRepository.findOne({ uuid: encounterUuid });
        const patientId = encounter?.getPatientId() ?? null;
        const patient = patientId === null ? null : await this.patientRepository.findOne({ uuid: patientId });
        if (encounter === null || patientId === null || patient === null) {
            return null;
        }
        if (patient.getIsConfirmed() && patient.getMemorableLabel() !== null) {
            return null;
        }
        const closest = await this.confirmationReader.findClosestConfirmedPatient(encounter, patientId);
        const subject = await this.identityReader.readFor(patient);
        const summary = await this.encounterRepository.findEncounterSummary(encounter.getUuid());

        return new LoadedVoiceIdentification(
            encounter,
            patientId,
            subject,
            !patient.getIsConfirmed(),
            await this.getSummaryParagraphs(encounter, summary),
            summary?.getPseudonymProposals() ?? [],
            closest,
        );
    }

    /** The complete summary's paragraphs, else a single transcript excerpt. */
    private async getSummaryParagraphs(
        encounter: Encounter,
        summary: EncounterSummary | null,
    ): Promise<readonly string[]> {
        if (summary?.isSummarized()) {
            const paragraphs = summary.getParagraphs();
            if (paragraphs.length > 0) {
                return paragraphs;
            }
        }
        const transcription = await this.encounterRepository.findTranscription(encounter);
        const excerpt = transcription?.getOpeningWords() ?? '';

        return excerpt === '' ? [] : [excerpt];
    }
}

Container.register(
    VoiceIdentificationLoader,
    () =>
        new VoiceIdentificationLoader(
            Container.get(EncounterRepository),
            Container.get(PatientRepository),
            Container.get(PatientIdentityReader),
            Container.get(PatientConfirmationReader),
        ),
);
