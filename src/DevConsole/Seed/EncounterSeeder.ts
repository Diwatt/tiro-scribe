import { AppLogger } from '@/Core/AppLogger';
import { Container } from '@/Core/Container';
import { CursorUnit } from '@/Entity/CursorUnit';
import { Encounter } from '@/Entity/Encounter';
import { EncounterStatus } from '@/Entity/EncounterStatus';
import { ExecutionMode } from '@/Entity/ExecutionMode';
import { Patient } from '@/Entity/Patient';
import { QueueItem } from '@/Entity/QueueItem';
import { StepKey } from '@/Entity/StepKey';
import { EncounterRepository } from '@/Repository/EncounterRepository';
import { PatientRepository } from '@/Repository/PatientRepository';
import { QueueItemRepository } from '@/Repository/QueueItemRepository';
import { SeededEncounter } from '../Data/SeededEncounter';
import { FixtureException } from '../Exception/FixtureException';

/**
 * Inserts an encounter for an encrypted .dat file: Encounter (ToProcess), Patient with an empty biocode, and the
 * VAD QueueItem that starts the step queue. The pipeline then processes it like a recorded session.
 */
export class EncounterSeeder {
    public constructor(private readonly logger: AppLogger) {}

    /** @throws {FixtureException} When an argument is missing or the duration is not positive. */
    public async seed(therapistUuid: string, encryptedPath: string, durationMs: number): Promise<SeededEncounter> {
        EncounterSeeder.assertValidArguments(therapistUuid, encryptedPath, durationMs);

        const encounter = Encounter.create(therapistUuid);
        encounter.addEncryptedAudioPathWithDuration(encryptedPath, durationMs);
        encounter.setStatus(EncounterStatus.ToProcess);

        const patient = new Patient({ encounterId: encounter.getUuid() });
        const queueItem = QueueItem.createForStep(
            encounter.getUuid(),
            encryptedPath,
            StepKey.Vad,
            CursorUnit.Ms,
            ExecutionMode.Background,
        );

        await Container.get(EncounterRepository).persist(encounter);
        await Container.get(PatientRepository).persist(patient);
        await Container.get(QueueItemRepository).persist(queueItem);

        this.logger.info('EncounterSeeder: encounter seeded', {
            encounterUuid: encounter.getUuid(),
            patientUuid: patient.getUuid(),
            queueItemUuid: queueItem.getUuid(),
            durationMs,
        });

        return new SeededEncounter(encounter, patient, queueItem);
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
            throw new FixtureException('Encrypted audio path is required to seed an encounter', 'ENCRYPTED_PATH_REQUIRED');
        }

        if (!Number.isFinite(durationMs) || durationMs <= 0) {
            throw new FixtureException(
                `Invalid duration: ${durationMs}ms (expected a positive duration)`,
                'INVALID_DURATION',
            );
        }
    }
}

Container.register(EncounterSeeder, () => new EncounterSeeder(Container.get(AppLogger)));
