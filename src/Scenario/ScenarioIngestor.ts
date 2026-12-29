import { AppLogger } from '@/Core/AppLogger';
import { Container } from '@/Core/Container';
import { Encounter } from '@/Entity/Encounter';
import { EncounterStatus } from '@/Entity/Value/EncounterStatus';
import { QueueItemStatus } from '@/Entity/Value/QueueItemStatus';
import type { StepKey } from '@/Entity/Value/StepKey';
import type { Clock } from '@/Pipeline';
import { PipelineLifecycle, SystemClock } from '@/Pipeline';
import { EncounterRepository } from '@/Repository/EncounterRepository';
import { QueueItemRepository } from '@/Repository/QueueItemRepository';
import { TherapistRepository } from '@/Repository/TherapistRepository';
import { ScenarioException } from './Exception/ScenarioException';
import { ScenarioAudioEncryptor } from './ScenarioAudioEncryptor';
import { ScenarioIngestJournal } from './ScenarioIngestJournal';
import { ScenarioPackLocation } from './ScenarioPackLocation';
import type { ScenarioGuest } from './Value/ScenarioGuest';
import { ScenarioIngestProgress } from './Value/ScenarioIngestProgress';
import { ScenarioIngestResult } from './Value/ScenarioIngestResult';
import type { ScenarioPack } from './Value/ScenarioPack';
import type { ScenarioSession } from './Value/ScenarioSession';

type ProgressListener = (progress: ScenarioIngestProgress) => void;

/**
 * ScenarioIngestor - the ingestion orchestrator, outside the pipeline: it
 * seals each pack WAV into the vault with the recorder's format, persists
 * one Encounter at the manifest date, enqueues the full step graph and waits
 * for every step (EmbeddingIndexStep included) to complete before the next
 * session. Sessions run strictly one at a time, guest by guest; the journal
 * records each session as it enters the queue so a relaunch never duplicates
 * one, and pause takes effect at the next session boundary.
 */
export class ScenarioIngestor {
    public static readonly POLL_INTERVAL_MS = 1000;
    public static readonly SESSION_TIMEOUT_MS = 60 * 60 * 1000;

    private isPauseRequested = false;

    public constructor(
        private readonly packLocation: ScenarioPackLocation,
        private readonly audioEncryptor: ScenarioAudioEncryptor,
        private readonly journal: ScenarioIngestJournal,
        private readonly encounterRepository: EncounterRepository,
        private readonly queueItemRepository: QueueItemRepository,
        private readonly therapistRepository: TherapistRepository,
        private readonly pipeline: PipelineLifecycle,
        private readonly clock: Clock,
        private readonly logger: AppLogger,
    ) {}

    public async ingestAll(pack: ScenarioPack, onProgress: ProgressListener): Promise<ScenarioIngestResult> {
        return this.ingestGuests(pack, pack.guests.map((_guest, guestIndex) => guestIndex), onProgress);
    }

    public async ingestGuest(
        pack: ScenarioPack,
        guestId: string,
        onProgress: ProgressListener,
    ): Promise<ScenarioIngestResult> {
        const guestIndex = pack.guests.findIndex((guest) => guest.id === guestId);
        if (guestIndex === -1) {
            throw new ScenarioException(`The scenario pack has no guest ${guestId}`, 'GUEST_NOT_FOUND');
        }

        return this.ingestGuests(pack, [guestIndex], onProgress);
    }

    public pause(): void {
        this.isPauseRequested = true;
    }

    public resume(): void {
        this.isPauseRequested = false;
    }

    private getProgress(
        guest: ScenarioGuest,
        session: ScenarioSession,
        sessionIndex: number,
        stepKey: StepKey | null,
        startedAtMs: number,
    ): ScenarioIngestProgress {
        const sessionPosition = sessionIndex + 1;
        const nbSessions = guest.sessions.length;
        const elapsedMs = this.clock.now() - startedAtMs;

        return new ScenarioIngestProgress(guest, session, sessionPosition, nbSessions, stepKey, elapsedMs);
    }

    private async ingestGuests(
        pack: ScenarioPack,
        guestIndexes: readonly number[],
        onProgress: ProgressListener,
    ): Promise<ScenarioIngestResult> {
        const therapist = await this.therapistRepository.findCurrent();
        if (therapist === null) {
            throw new ScenarioException(
                'No therapist on file: finish onboarding before loading a pack',
                'THERAPIST_MISSING',
            );
        }
        const ingestedSessionIds = await this.journal.read();
        let nbIngestedSessions = 0;
        for (const guestIndex of guestIndexes) {
            const guest = pack.guests[guestIndex] as ScenarioGuest;
            for (let sessionIndex = 0; sessionIndex < guest.sessions.length; sessionIndex += 1) {
                const session = guest.sessions[sessionIndex] as ScenarioSession;
                if (ingestedSessionIds.has(session.id)) {
                    continue;
                }
                if (this.isPauseRequested) {
                    return new ScenarioIngestResult(true, nbIngestedSessions);
                }
                await this.ingestSession(therapist.getUuid(), guest, session, sessionIndex, onProgress);
                nbIngestedSessions += 1;
            }
        }

        return new ScenarioIngestResult(false, nbIngestedSessions);
    }

    private async ingestSession(
        therapistUuid: string,
        guest: ScenarioGuest,
        session: ScenarioSession,
        sessionIndex: number,
        onProgress: ProgressListener,
    ): Promise<void> {
        const startedAtMs = this.clock.now();
        const publish = (stepKey: StepKey | null): void => {
            onProgress(this.getProgress(guest, session, sessionIndex, stepKey, startedAtMs));
        };
        publish(null);
        const encounter = Encounter.create(therapistUuid);
        encounter.setCreatedAt(session.recordedAt);
        encounter.setStatus(EncounterStatus.ToProcess);
        const encrypted = await this.audioEncryptor.encrypt(
            this.packLocation.getFilePath(session.file),
            encounter.getSessionId(),
        );
        encounter.addEncryptedAudioPathWithDuration(encrypted.encryptedPath, encrypted.durationMs);
        await this.encounterRepository.persist(encounter);
        await this.pipeline.enqueueEncounter(encounter);
        // Recorded as soon as the encounter is queued: a relaunch never duplicates it,
        // and the pipeline backfill picks an interrupted queue item up at boot.
        await this.journal.add(session.id);
        this.logger.info('[ScenarioIngestor] session queued', {
            guestId: guest.id,
            sessionId: session.id,
            encounterUuid: encounter.getUuid(),
            durationMs: encrypted.durationMs,
        });
        await this.waitForCompletion(encounter, publish);
    }

    private async waitForCompletion(encounter: Encounter, publish: (stepKey: StepKey | null) => void): Promise<void> {
        const startedAtMs = this.clock.now();
        this.pipeline.requestProcessing();
        while (true) {
            const items = await this.queueItemRepository.findByEncounter(encounter.getUuid());
            const running = items.find((item) => item.getStatus() === QueueItemStatus.Running);
            const waiting = items.find(
                (item) =>
                    item.getStatus() === QueueItemStatus.Pending || item.getStatus() === QueueItemStatus.Paused,
            );
            publish(running?.getStep() ?? waiting?.getStep() ?? null);
            if (items.length > 0 && items.every((item) => item.getStatus() === QueueItemStatus.Completed)) {
                return;
            }
            if (this.clock.now() - startedAtMs > ScenarioIngestor.SESSION_TIMEOUT_MS) {
                throw new ScenarioException(
                    `Session ${encounter.getUuid()} did not complete within the scenario timeout`,
                    'SESSION_TIMEOUT',
                );
            }
            await this.clock.sleep(ScenarioIngestor.POLL_INTERVAL_MS);
        }
    }
}

Container.register(
    ScenarioIngestor,
    () =>
        new ScenarioIngestor(
            Container.get(ScenarioPackLocation),
            Container.get(ScenarioAudioEncryptor),
            Container.get(ScenarioIngestJournal),
            Container.get(EncounterRepository),
            Container.get(QueueItemRepository),
            Container.get(TherapistRepository),
            Container.get(PipelineLifecycle),
            Container.get(SystemClock),
            Container.get(AppLogger),
        ),
);
