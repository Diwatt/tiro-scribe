import { AppLogger } from '@/Core/AppLogger';
import { Container } from '@/Core/Container';
import { Encounter } from '@/Entity/Encounter';
import { EncounterStatus } from '@/Entity/Value/EncounterStatus';
import type { Clock } from '@/Pipeline';
import { PipelineLifecycle, SystemClock } from '@/Pipeline';
import { EncounterRepository } from '@/Repository/EncounterRepository';
import { TherapistRepository } from '@/Repository/TherapistRepository';
import { AudioFileEncryptor } from './AudioFileEncryptor';
import { ScenarioException } from './Exception/ScenarioException';
import { IngestJournal } from './IngestJournal';
import { PackLocation } from './PackLocation';
import type { Guest } from './Value/Guest';
import { IngestPersistence } from './Value/IngestPersistence';
import { IngestProgress } from './Value/IngestProgress';
import { IngestResult } from './Value/IngestResult';
import type { Pack } from './Value/Pack';
import { PackAudioSource } from './Value/PackAudioSource';
import type { Session } from './Value/Session';

type ProgressListener = (progress: IngestProgress) => void;

/**
 * Ingestor - seals each pack WAV into the vault, persists the
 * Encounter at its manifest date and enqueues its full step graph; the
 * queue fills and the processing runs on its own.
 */
export class Ingestor {
    private isPauseRequested = false;

    public constructor(
        private readonly packAudioSource: PackAudioSource,
        private readonly persistence: IngestPersistence,
        private readonly pipeline: PipelineLifecycle,
        private readonly clock: Clock,
        private readonly logger: AppLogger,
    ) {}

    public async ingestAll(pack: Pack, onProgress: ProgressListener): Promise<IngestResult> {
        return this.ingestGuests(
            pack,
            pack.guests.map((_guest, guestIndex) => guestIndex),
            onProgress,
        );
    }

    public async ingestGuest(pack: Pack, guestId: string, onProgress: ProgressListener): Promise<IngestResult> {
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

    private getProgress(guest: Guest, session: Session, sessionIndex: number, startedAtMs: number): IngestProgress {
        const sessionPosition = sessionIndex + 1;
        const nbSessions = guest.sessions.length;
        const elapsedMs = this.clock.now() - startedAtMs;

        return new IngestProgress(guest, session, sessionPosition, nbSessions, elapsedMs);
    }

    private async ingestGuests(
        pack: Pack,
        guestIndexes: readonly number[],
        onProgress: ProgressListener,
    ): Promise<IngestResult> {
        const therapist = await this.persistence.therapistRepository.findCurrent();
        if (therapist === null) {
            throw new ScenarioException(
                'No therapist on file: finish onboarding before loading a pack',
                'THERAPIST_MISSING',
            );
        }
        const ingestedSessionIds = await this.persistence.journal.getSessionIds();
        let nbIngestedSessions = 0;
        for (const guestIndex of guestIndexes) {
            const guest = pack.guests[guestIndex] as Guest;
            for (let sessionIndex = 0; sessionIndex < guest.sessions.length; sessionIndex += 1) {
                const session = guest.sessions[sessionIndex] as Session;
                if (ingestedSessionIds.has(session.id)) {
                    continue;
                }
                if (this.isPauseRequested) {
                    return new IngestResult(true, nbIngestedSessions);
                }
                await this.ingestSession(therapist.getUuid(), guest, session, sessionIndex, onProgress);
                nbIngestedSessions += 1;
            }
        }

        return new IngestResult(false, nbIngestedSessions);
    }

    private async ingestSession(
        therapistUuid: string,
        guest: Guest,
        session: Session,
        sessionIndex: number,
        onProgress: ProgressListener,
    ): Promise<void> {
        const startedAtMs = this.clock.now();
        onProgress(this.getProgress(guest, session, sessionIndex, startedAtMs));
        const encounter = Encounter.create(therapistUuid);
        encounter.setCreatedAt(session.recordedAt);
        encounter.setStatus(EncounterStatus.ToProcess);
        const encrypted = await this.packAudioSource.audioFileEncryptor.encryptForSession(
            this.packAudioSource.packLocation.getFilePath(session.file),
            encounter.getSessionId(),
        );
        encounter.addEncryptedAudioPathWithDuration(encrypted.encryptedPath, encrypted.durationMs);
        await this.persistence.encounterRepository.persist(encounter);
        await this.pipeline.enqueueEncounter(encounter);
        // Recorded as soon as the encounter is queued: a relaunch never duplicates it,
        // and the pipeline backfill picks an interrupted queue item up at boot.
        await this.persistence.journal.add(session.id);
        this.logger.info('[Ingestor] session queued', {
            guestId: guest.id,
            sessionId: session.id,
            encounterUuid: encounter.getUuid(),
            durationMs: encrypted.durationMs,
        });
    }
}

Container.register(
    Ingestor,
    () =>
        new Ingestor(
            new PackAudioSource(Container.get(PackLocation), Container.get(AudioFileEncryptor)),
            new IngestPersistence(
                Container.get(EncounterRepository),
                Container.get(TherapistRepository),
                Container.get(IngestJournal),
            ),
            Container.get(PipelineLifecycle),
            Container.get(SystemClock),
            Container.get(AppLogger),
        ),
);
