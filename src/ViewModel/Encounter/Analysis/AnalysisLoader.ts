import { Container } from '@/Core/Container';
import type { Encounter, Patient } from '@/Entity';
import { EncounterNotFoundException } from '@/Exception';
import {
    EncounterDurationBasis,
    EncounterProgress,
    EncounterProgressInput,
    EncounterReadiness,
    EncounterSummaryPlanner,
    EncryptedAudioPresence,
    StepDurationEstimator,
    TranscriptionCoverage,
} from '@/Pipeline';
import { AsrSegmentRepository } from '@/Repository/AsrSegmentRepository';
import { EncounterRepository } from '@/Repository/EncounterRepository';
import { PatientRepository } from '@/Repository/PatientRepository';
import { QueueItemRepository } from '@/Repository/QueueItemRepository';
import { PatientConfirmationReader } from '@/Service/PatientConfirmationReader';
import { PatientIdentityReader } from '@/Service/PatientIdentityReader';
import { AttachedPatient } from './Value/AttachedPatient';
import { LoadedAnalysis } from './Value/LoadedAnalysis';
import { LoadedPatientConfirmation } from './Value/LoadedPatientConfirmation';
import { RepositoryCollection } from './Value/RepositoryCollection';

/** AnalysisLoader - reads everything the analysis follow-up of one
 * encounter shows: its queue items, transcription, attached subject and the
 * confirmation a provisional voice still waits for. */
export class AnalysisLoader {
    public constructor(
        private readonly repositories: RepositoryCollection,
        private readonly encryptedAudioPresence: EncryptedAudioPresence,
        private readonly confirmationReader: PatientConfirmationReader,
        private readonly identityReader: PatientIdentityReader,
        private readonly summaryPlanner: EncounterSummaryPlanner,
        private readonly durationEstimator: StepDurationEstimator,
    ) {}

    /** Throws EncounterNotFoundException when the encounter is gone. */
    public async load(encounterUuid: string): Promise<LoadedAnalysis> {
        const encounter = await this.repositories.encounter.findOne({ uuid: encounterUuid });
        if (encounter === null) {
            throw new EncounterNotFoundException(encounterUuid);
        }
        const queueItems = await this.repositories.queueItem.findByEncounter(encounterUuid);
        const nbPlannedSegments = await this.repositories.asrSegment.countForEncounter(encounterUuid);
        const transcription = await this.repositories.encounter.findTranscription(encounter);
        const nbSpeechTurns = transcription === null ? null : transcription.getSpeechTurns().length;
        const nbSummaryBlocks =
            transcription === null ? null : this.summaryPlanner.plan(transcription.getSpeechTurns()).length;
        const estimate = await this.durationEstimator.estimate(
            new EncounterDurationBasis(encounter.getTotalDuration(), nbPlannedSegments, nbSpeechTurns, nbSummaryBlocks),
        );
        const progress = EncounterProgress.fromQueueItems(
            queueItems,
            new EncounterProgressInput(encounter.getTotalDuration(), nbPlannedSegments)
                .withTranscriptionCoverage(new TranscriptionCoverage(nbSpeechTurns ?? 0, nbSummaryBlocks ?? 0))
                .withExpectedMsByStep(estimate.expectedMsByStep),
        );
        const patient = await this.getPatient(encounter);
        const encounterPatient = patient === null ? null : await this.identityReader.readFor(patient);
        const patientConfirmation = patient === null ? null : await this.getPatientConfirmation(encounter, patient);
        const isAudioDestroyed = this.encryptedAudioPresence.isAudioDestroyed(encounter, queueItems);

        return new LoadedAnalysis(
            encounter,
            queueItems,
            progress,
            EncounterReadiness.fromQueueItems(queueItems),
            transcription,
            new AttachedPatient(encounterPatient, patientConfirmation),
            isAudioDestroyed,
        );
    }

    private async getPatient(encounter: Encounter): Promise<Patient | null> {
        const patientId = encounter.getPatientId();
        if (patientId === null) {
            return null;
        }

        return this.repositories.patient.findOne({ uuid: patientId });
    }

    private async getPatientConfirmation(
        encounter: Encounter,
        provisionalPatient: Patient,
    ): Promise<LoadedPatientConfirmation | null> {
        if (!(await this.confirmationReader.isVoiceConfirmationNeeded(provisionalPatient))) {
            return null;
        }
        const provisionalPatientId = provisionalPatient.getUuid();
        const closest = await this.confirmationReader.findClosestConfirmedPatient(encounter, provisionalPatientId);

        return new LoadedPatientConfirmation(provisionalPatientId, closest);
    }
}

Container.register(
    AnalysisLoader,
    () =>
        new AnalysisLoader(
            new RepositoryCollection(
                Container.get(EncounterRepository),
                Container.get(QueueItemRepository),
                Container.get(AsrSegmentRepository),
                Container.get(PatientRepository),
            ),
            Container.get(EncryptedAudioPresence),
            Container.get(PatientConfirmationReader),
            Container.get(PatientIdentityReader),
            Container.get(EncounterSummaryPlanner),
            Container.get(StepDurationEstimator),
        ),
);
