import { AppLogger } from '@/Core/AppLogger';
import { Container } from '@/Core/Container';
import { Encounter } from '@/Entity/Encounter';
import { EncounterStatus } from '@/Entity/Value/EncounterStatus';
import type { Clock } from '@/Pipeline';
import { PipelineLifecycle, SystemClock } from '@/Pipeline';
import { EncounterRepository } from '@/Repository/EncounterRepository';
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
 * ScenarioIngestor - seals each pack WAV into the vault, persists the
 * Encounter at its manifest date and enqueues its full step graph; the
 * queue fills and the processing runs on its own.
 */
export class ScenarioIngestor {
    private isPauseRequested = false;

    public constructor(
        private readonly packLocation: ScenarioPackLocation,
        private readonly audioEncryptor: ScenarioAudioEncryptor,
        private readonly journal: ScenarioIngestJournal,
        private readonly encounterRepository: EncounterRepository,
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
        startedAtMs: number,
    ): ScenarioIngestProgress {
        const sessionPosition = sessionIndex + 1;
        const nbSessions = guest.sessions.length;
        const elapsedMs = this.clock.now() - startedAtMs;

        return new ScenarioIngestProgress(guest, session, sessionPosition, nbSessions, elapsedMs);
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
        onProgress(this.getProgress(guest, session, sessionIndex, startedAtMs));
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
            Container.get(TherapistRepository),
            Container.get(PipelineLifecycle),
            Container.get(SystemClock),
            Container.get(AppLogger),
        ),
);
