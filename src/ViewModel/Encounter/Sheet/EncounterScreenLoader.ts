import { AppLogger } from '@/Core/AppLogger';
import { Container } from '@/Core/Container';
import type { Encounter, EncounterSummary, Patient } from '@/Entity';
import { EncounterNotFoundException, ErrorMessage } from '@/Exception';
import { EncounterProsodyComparator, ProsodyMeasure, VoiceHistoryLoader } from '@/Pipeline';
import { EncounterRepository } from '@/Repository/EncounterRepository';
import { PatientRepository } from '@/Repository/PatientRepository';
import { QueueItemRepository } from '@/Repository/QueueItemRepository';
import { EncryptedAudioPresence } from '@/Service/EncryptedAudioPresence';
import { PatientConfirmationReader } from '@/Service/PatientConfirmationReader';
import { PatientIdentityReader } from '@/Service/PatientIdentityReader';
import { EncounterJobStatus } from './Value/EncounterJobStatus';
import type { EncounterSummaryContent } from './Value/EncounterSummaryContent';
import type { EncounterVoice } from './Value/EncounterVoice';
import { LoadedEncounter } from './Value/LoadedEncounter';
import { MeasuredVoice } from './Value/MeasuredVoice';
import { MissingSummary } from './Value/MissingSummary';
import { UnmeasuredVoice } from './Value/UnmeasuredVoice';
import { WrittenSummary } from './Value/WrittenSummary';

/** EncounterScreenLoader - reads everything the encounter screen shows: its
 * transcript, subject, summary, voice report and queue state. Throws
 * EncounterNotFoundException when the encounter is gone. */
export class EncounterScreenLoader {
    public constructor(
        private readonly logger: AppLogger,
        private readonly encounterRepository: EncounterRepository,
        private readonly patientRepository: PatientRepository,
        private readonly queueItemRepository: QueueItemRepository,
        private readonly prosodyComparator: EncounterProsodyComparator,
        private readonly voiceHistoryLoader: VoiceHistoryLoader,
        private readonly encryptedAudioPresence: EncryptedAudioPresence,
        private readonly confirmationReader: PatientConfirmationReader,
        private readonly identityReader: PatientIdentityReader,
    ) {}

    public async load(uuid: string): Promise<LoadedEncounter> {
        const encounter = await this.encounterRepository.findOne({ uuid });
        if (encounter === null) {
            throw new EncounterNotFoundException(uuid);
        }
        const transcription = await this.encounterRepository.findTranscription(encounter);
        const summary = await this.encounterRepository.findEncounterSummary(uuid);
        // The queue decides the state, never the presence of a transcript
        // row: the asr step writes it segment by segment.
        const queueItems = await this.queueItemRepository.findByEncounter(uuid);
        const patient = await this.getPatient(encounter);
        const subject = patient === null ? null : await this.identityReader.readFor(patient);
        const encounterRank =
            subject === null
                ? null
                : await this.encounterRepository.getRankForPatient(encounter, subject.patientId);
        const voice = await this.loadVoice(encounter);
        const isAudioDestroyed = this.encryptedAudioPresence.isAudioDestroyed(encounter, queueItems);
        const queue = EncounterJobStatus.fromQueueItems(queueItems, isAudioDestroyed);
        const needsVoiceConfirmation = await this.confirmationReader.isVoiceConfirmationNeeded(patient);

        return new LoadedEncounter(
            encounter,
            transcription?.getSpeechTurns() ?? [],
            subject,
            encounterRank,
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

        return this.patientRepository.findOne({ uuid: patientId });
    }

    private getSummary(summary: EncounterSummary | null): EncounterSummaryContent {
        if (summary === null) {
            return new MissingSummary();
        }

        return new WrittenSummary(summary);
    }

    /** A voice report that cannot be read leaves the voice tab absent, never the fiche in error. */
    private async loadVoice(encounter: Encounter): Promise<EncounterVoice> {
        try {
            const prosody = await this.prosodyComparator.compare(encounter);
            const history = await this.voiceHistoryLoader.load(encounter, ProsodyMeasure.HABIT_MONITORED_MEASURES);

            return new MeasuredVoice(prosody, history);
        } catch (error: unknown) {
            this.logger.warn('[EncounterScreenLoader] voice unreadable', {
                uuid: encounter.getUuid(),
                message: ErrorMessage.describe(error),
            });

            return new UnmeasuredVoice();
        }
    }
}

Container.register(
    EncounterScreenLoader,
    () =>
        new EncounterScreenLoader(
            Container.get(AppLogger),
            Container.get(EncounterRepository),
            Container.get(PatientRepository),
            Container.get(QueueItemRepository),
            Container.get(EncounterProsodyComparator),
            Container.get(VoiceHistoryLoader),
            Container.get(EncryptedAudioPresence),
            Container.get(PatientConfirmationReader),
            Container.get(PatientIdentityReader),
        ),
);
