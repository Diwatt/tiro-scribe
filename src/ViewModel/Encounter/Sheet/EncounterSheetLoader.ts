import { AppLogger } from '@/Core/AppLogger';
import { Container } from '@/Core/Container';
import type { Encounter, EncounterSummary, Patient } from '@/Entity';
import { EncounterNotFoundException, ErrorMessage } from '@/Exception';
import { EncounterProsodyComparator, EncryptedAudioPresence, ProsodyMeasure, VoiceHistoryLoader } from '@/Pipeline';
import { EncounterRepository } from '@/Repository/EncounterRepository';
import { PatientRepository } from '@/Repository/PatientRepository';
import { QueueItemRepository } from '@/Repository/QueueItemRepository';
import { PatientConfirmationReader } from '@/Service/PatientConfirmationReader';
import { PatientIdentityReader } from '@/Service/PatientIdentityReader';
import { EncounterJobStatus } from './Value/EncounterJobStatus';
import { LoadedEncounter } from './Value/LoadedEncounter';
import type { LoadedSummary } from './Value/LoadedSummary';
import type { LoadedVoice } from './Value/LoadedVoice';
import { MeasuredVoice } from './Value/MeasuredVoice';
import { MissingSummary } from './Value/MissingSummary';
import { RankedPatient } from './Value/RankedPatient';
import { RepositoryCollection } from './Value/RepositoryCollection';
import { UnmeasuredVoice } from './Value/UnmeasuredVoice';
import { WrittenSummary } from './Value/WrittenSummary';

/** EncounterSheetLoader - reads everything the encounter screen shows: its
 * transcript, subject, summary, voice report and queue state. Throws
 * EncounterNotFoundException when the encounter is gone. */
export class EncounterSheetLoader {
    public constructor(
        private readonly logger: AppLogger,
        private readonly repositories: RepositoryCollection,
        private readonly prosodyComparator: EncounterProsodyComparator,
        private readonly voiceHistoryLoader: VoiceHistoryLoader,
        private readonly encryptedAudioPresence: EncryptedAudioPresence,
        private readonly confirmationReader: PatientConfirmationReader,
        private readonly identityReader: PatientIdentityReader,
    ) {}

    public async load(uuid: string): Promise<LoadedEncounter> {
        const encounter = await this.repositories.encounter.findOne({ uuid });
        if (encounter === null) {
            throw new EncounterNotFoundException(uuid);
        }
        const transcription = await this.repositories.encounter.findTranscription(encounter);
        const summary = await this.repositories.encounter.findEncounterSummary(uuid);
        // The queue decides the state, never the presence of a transcript
        // row: the asr step writes it segment by segment.
        const queueItems = await this.repositories.queueItem.findByEncounter(uuid);
        const patient = await this.getPatient(encounter);
        const encounterPatient = patient === null ? null : await this.identityReader.readFor(patient);
        const encounterRank =
            encounterPatient === null ? null : await this.repositories.encounter.getRankForPatient(encounter, encounterPatient.patientId);
        const voice = await this.loadVoice(encounter);
        const isAudioDestroyed = this.encryptedAudioPresence.isAudioDestroyed(encounter, queueItems);
        const queue = EncounterJobStatus.fromQueueItems(queueItems, isAudioDestroyed);
        const needsVoiceConfirmation = await this.confirmationReader.isVoiceConfirmationNeeded(patient);

        return new LoadedEncounter(
            encounter,
            transcription?.getSpeechTurns() ?? [],
            new RankedPatient(encounterPatient, encounterRank),
            this.getSummary(summary),
            voice,
            queue,
            needsVoiceConfirmation,
        );
    }

    private async getPatient(encounter: Encounter): Promise<Patient | null> {
        const patientId = encounter.getPatientId();
        if (patientId === null) {
            return null;
        }

        return this.repositories.patient.findOne({ uuid: patientId });
    }

    private getSummary(summary: EncounterSummary | null): LoadedSummary {
        if (summary === null) {
            return new MissingSummary();
        }

        return new WrittenSummary(summary);
    }

    /** A voice report that cannot be read leaves the voice tab absent, never the encounter sheet in error. */
    private async loadVoice(encounter: Encounter): Promise<LoadedVoice> {
        try {
            const prosody = await this.prosodyComparator.compare(encounter);
            const history = await this.voiceHistoryLoader.load(encounter, ProsodyMeasure.HABIT_MONITORED_MEASURES);

            return new MeasuredVoice(prosody, history);
        } catch (error: unknown) {
            this.logger.warn('[EncounterSheetLoader] voice unreadable', {
                uuid: encounter.getUuid(),
                message: ErrorMessage.describe(error),
            });

            return new UnmeasuredVoice();
        }
    }
}

Container.register(
    EncounterSheetLoader,
    () =>
        new EncounterSheetLoader(
            Container.get(AppLogger),
            new RepositoryCollection(
                Container.get(EncounterRepository),
                Container.get(PatientRepository),
                Container.get(QueueItemRepository),
            ),
            Container.get(EncounterProsodyComparator),
            Container.get(VoiceHistoryLoader),
            Container.get(EncryptedAudioPresence),
            Container.get(PatientConfirmationReader),
            Container.get(PatientIdentityReader),
        ),
);
