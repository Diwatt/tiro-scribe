import { SecureRecorder } from 'secure-recorder';
import { AppLogger } from '@/Core/AppLogger';
import { Container } from '@/Core/Container';
import type { Encounter } from '@/Entity/Encounter';
import { EncounterStatus } from '@/Entity/EncounterStatus';
import { RecordingStatus } from '@/Pipeline/DeviceState/RecordingStatus';
import { EncounterRepository } from '@/Repository/EncounterRepository';

type MeasureRecordedAudio = (encryptedPath: string) => Promise<number>;

/**
 * RecordingRecovery - the boot-time handling of a session a crash cut short:
 * an encounter left Recording or Paused never went through stop(), so its
 * persisted duration is stale and the native session it held is gone. The
 * audio the encrypted file actually carries becomes the encounter duration
 * and the encounter moves to ToProcess, where the queue backfill picks it
 * up. A capture that is still live (a hot pipeline rebuild during an active
 * recording) skips the whole pass: the encounter it records belongs to the
 * running session, never to recovery.
 */
export class RecordingRecovery {
    public constructor(
        private readonly logger: AppLogger,
        private readonly encounterRepository: EncounterRepository,
        private readonly recordingStatus: RecordingStatus,
        private readonly measureRecordedAudio: MeasureRecordedAudio = (encryptedPath) =>
            SecureRecorder.measureRecordedAudio(encryptedPath),
    ) {}

    public async recoverInterruptedRecordings(): Promise<void> {
        if (this.recordingStatus.isRecordingInProgress()) {
            this.logger.info('[RecordingRecovery] capture still live, recovery skipped');

            return;
        }

        const interrupted = [
            ...(await this.encounterRepository.findByStatus(EncounterStatus.Recording)),
            ...(await this.encounterRepository.findByStatus(EncounterStatus.Paused)),
        ];
        for (const encounter of interrupted) {
            await this.recover(encounter);
        }
    }

    private async recover(encounter: Encounter): Promise<void> {
        try {
            const recordedDurationMs = await this.measureRecordedAudio(encounter.getEncryptedAudioPaths()[0] ?? '');
            await this.encounterRepository.updateStatus(encounter, EncounterStatus.ToProcess, recordedDurationMs);
            this.logger.info('[RecordingRecovery] recovered interrupted recording', {
                encounterUuid: encounter.getUuid(),
                recordedDurationMs,
            });
        } catch (error: unknown) {
            this.logger.error('[RecordingRecovery] recovery failed', {
                encounterUuid: encounter.getUuid(),
                message: error instanceof Error ? error.message : String(error),
            });
        }
    }
}

Container.register(
    RecordingRecovery,
    () =>
        new RecordingRecovery(
            Container.get(AppLogger),
            Container.get(EncounterRepository),
            Container.get(RecordingStatus),
        ),
);
