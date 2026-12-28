import { AppLogger } from '@/Core/AppLogger';
import { Container } from '@/Core/Container';
import { CursorUnit } from '@/Entity/Value/CursorUnit';
import { Encounter } from '@/Entity/Encounter';
import { EncounterStatus } from '@/Entity/Value/EncounterStatus';
import { ExecutionMode } from '@/Entity/Value/ExecutionMode';
import { QueueItem } from '@/Entity/QueueItem';
import { StepKey } from '@/Entity/Value/StepKey';
import { StepQueue } from '@/Pipeline';
import { EncounterRepository } from '@/Repository/EncounterRepository';
import { QueueItemRepository } from '@/Repository/QueueItemRepository';
import { FixtureException } from '../Exception/FixtureException';
import { SeededEncounter } from '../Value/SeededEncounter';

/**
 * Inserts an encounter for an encrypted .dat file: Encounter (ToProcess) and the VAD QueueItem that starts
 * the step queue. The pipeline then processes it like a recorded session; the diarization pass
 * creates or attaches the Patient (no placeholder row: a patient is born from a measured biocode).
 * The whole step graph is queued too: the VAD item alone completes the encounter, which would
 * destroy the audio before any transcription ran.
 */
export class EncounterSeeder {
    public constructor(
        private readonly stepQueue: StepQueue,
        private readonly logger: AppLogger,
    ) {}

    /** @throws {FixtureException} When an argument is missing or the duration is not positive. */
    public async seed(therapistUuid: string, encryptedPath: string, durationMs: number): Promise<SeededEncounter> {
        EncounterSeeder.assertValidArguments(therapistUuid, encryptedPath, durationMs);

        const encounter = Encounter.create(therapistUuid);
        encounter.addEncryptedAudioPathWithDuration(encryptedPath, durationMs);
        encounter.setStatus(EncounterStatus.ToProcess);

        const queueItem = QueueItem.createForStep(
            encounter.getUuid(),
            encryptedPath,
            StepKey.Vad,
            CursorUnit.Ms,
            ExecutionMode.Background,
        );

        await Container.get(EncounterRepository).persist(encounter);
        await Container.get(QueueItemRepository).persist(queueItem);
        await this.stepQueue.ensureQueueForEncounter(encounter);

        this.logger.info('EncounterSeeder: encounter seeded', {
            encounterUuid: encounter.getUuid(),
            queueItemUuid: queueItem.getUuid(),
            durationMs,
        });

        return new SeededEncounter(encounter, queueItem);
    }

    private static assertValidArguments(therapistUuid: string, encryptedPath: string, durationMs: number): void {
        if (typeof therapistUuid !== 'string') {
            throw new FixtureException(
                `Therapist uuid must be a string, got: ${typeof therapistUuid} (${String(therapistUuid)})`,
                'INVALID_THERAPIST_ID',
            );
        }

        if (therapistUuid.length === 0) {
            throw new FixtureException('Therapist uuid is required to seed an encounter', 'THERAPIST_ID_REQUIRED');
        }

        if (typeof encryptedPath !== 'string') {
            throw new FixtureException(
                `Encrypted audio path must be a string, got: ${typeof encryptedPath} (${String(encryptedPath)})`,
                'INVALID_ENCRYPTED_PATH',
            );
        }

        if (encryptedPath.length === 0) {
            throw new FixtureException(
                'Encrypted audio path is required to seed an encounter',
                'ENCRYPTED_PATH_REQUIRED',
            );
        }

        if (!Number.isFinite(durationMs) || durationMs <= 0) {
            throw new FixtureException(
                `Invalid duration: ${durationMs}ms (expected a positive duration)`,
                'INVALID_DURATION',
            );
        }
    }
}

Container.register(EncounterSeeder, () => new EncounterSeeder(Container.get(StepQueue), Container.get(AppLogger)));
