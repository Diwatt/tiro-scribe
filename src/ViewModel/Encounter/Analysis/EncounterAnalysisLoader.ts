import { Container } from '@/Core/Container';
import type { Encounter, Patient } from '@/Entity';
import { EncounterNotFoundException } from '@/Exception';
import { EncounterProgress, EncounterReadiness } from '@/Pipeline';
import { AsrSegmentRepository } from '@/Repository/AsrSegmentRepository';
import { EncounterRepository } from '@/Repository/EncounterRepository';
import { PatientRepository } from '@/Repository/PatientRepository';
import { QueueItemRepository } from '@/Repository/QueueItemRepository';
import { EncryptedAudioPresence } from '@/Service/EncryptedAudioPresence';
import { PatientConfirmationReader } from '@/Service/PatientConfirmationReader';
import { PatientIdentityReader } from '@/Service/PatientIdentityReader';
import { LoadedEncounterAnalysis } from './Value/LoadedEncounterAnalysis';
import { LoadedSubjectConfirmation } from './Value/LoadedSubjectConfirmation';

/** EncounterAnalysisLoader - reads everything the analysis follow-up of one
 * encounter shows: its queue items, transcription, attached subject and the
 * confirmation a provisional voice still waits for. */
export class EncounterAnalysisLoader {
    public constructor(
        private readonly encounterRepository: EncounterRepository,
        private readonly queueItemRepository: QueueItemRepository,
        private readonly asrSegmentRepository: AsrSegmentRepository,
        private readonly patientRepository: PatientRepository,
        private readonly encryptedAudioPresence: EncryptedAudioPresence,
        private readonly confirmationReader: PatientConfirmationReader,
        private readonly identityReader: PatientIdentityReader,
    ) {}

    /** Throws EncounterNotFoundException when the encounter is gone. */
    public async load(encounterUuid: string): Promise<LoadedEncounterAnalysis> {
        const encounter = await this.encounterRepository.findOne({ uuid: encounterUuid });
        if (encounter === null) {
            throw new EncounterNotFoundException(encounterUuid);
        }
        const queueItems = await this.queueItemRepository.findByEncounter(encounterUuid);
        const nbPlannedSegments = await this.asrSegmentRepository.countForEncounter(encounterUuid);
        const transcription = await this.encounterRepository.findTranscription(encounter);
        const patient = await this.getPatient(encounter);
        const subject = patient === null ? null : await this.identityReader.readFor(patient);
        const subjectConfirmation = patient === null ? null : await this.getSubjectConfirmation(encounter, patient);
        const isAudioDestroyed = this.encryptedAudioPresence.isAudioDestroyed(encounter, queueItems);

        return new LoadedEncounterAnalysis(
            encounter,
            queueItems,
            EncounterProgress.fromQueueItems(queueItems, encounter.getTotalDuration(), nbPlannedSegments),
            EncounterReadiness.fromQueueItems(queueItems),
            transcription,
            subject,
            subjectConfirmation,
            isAudioDestroyed,
        );
    }

    private async getPatient(encounter: Encounter): Promise<Patient | null> {
        const patientId = encounter.getPatientId();
        if (patientId === null) {
            return null;
        }

        return this.patientRepository.findOne({ uuid: patientId });
    }

    private async getSubjectConfirmation(
        encounter: Encounter,
        provisionalPatient: Patient,
    ): Promise<LoadedSubjectConfirmation | null> {
        if (!(await this.confirmationReader.isVoiceConfirmationNeeded(provisionalPatient))) {
            return null;
        }
        const provisionalPatientId = provisionalPatient.getUuid();
        const closest = await this.confirmationReader.findClosestConfirmedPatient(encounter, provisionalPatientId);

        return new LoadedSubjectConfirmation(provisionalPatientId, closest);
    }
}

Container.register(
    EncounterAnalysisLoader,
    () =>
        new EncounterAnalysisLoader(
            Container.get(EncounterRepository),
            Container.get(QueueItemRepository),
            Container.get(AsrSegmentRepository),
            Container.get(PatientRepository),
            Container.get(EncryptedAudioPresence),
            Container.get(PatientConfirmationReader),
            Container.get(PatientIdentityReader),
        ),
);
