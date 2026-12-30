import { AppLogger } from '@/Core/AppLogger';
import { Container } from '@/Core/Container';
import type { Encounter } from '@/Entity/Encounter';
import { EncounterStatus } from '@/Entity/Value/EncounterStatus';
import { ActiveRecordingTracker } from '@/Pipeline/DeviceState/ActiveRecordingTracker';
import type { RecordedAudioInspector } from '@/Pipeline/Recording/RecordedAudioInspector';
import { SecureRecordedAudioInspector } from '@/Pipeline/Recording/SecureRecordedAudioInspector';
import { EncounterRepository } from '@/Repository/EncounterRepository';
import { ErrorMessage } from '@/Exception';

/**
 * InterruptedRecordingRecoverer - the boot-time handling of a session a crash cut short:
 * an encounter left Recording or Paused never went through stop(), so its
 * persisted duration is stale and the native session it held is gone. The
 * inspection reads what the encrypted file actually carries - its duration
 * and whether its stream ends without the flagged terminator - and the
 * encounter moves to ToProcess carrying the interruption signal, where the
 * queue backfill picks it up. A capture that is still live (a hot pipeline
 * rebuild during an active recording) skips the whole pass: the encounter it
 * records belongs to the running session, never to recovery.
 */
export class InterruptedRecordingRecoverer {
    public constructor(
        private readonly logger: AppLogger,
        private readonly encounterRepository: EncounterRepository,
        private readonly recordingStatus: ActiveRecordingTracker,
        private readonly inspector: RecordedAudioInspector,
    ) {}

    public async recoverInterruptedRecordings(): Promise<void> {
        if (this.recordingStatus.isRecordingInProgress()) {
            this.logger.info('[InterruptedRecordingRecoverer] capture still live, recovery skipped');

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
            const inspection = await this.inspector.inspect(encounter.getEncryptedAudioPaths()[0] ?? '');
            await this.encounterRepository.markRecovered(encounter, inspection.durationMs, inspection.recovery);
            this.logger.info('[InterruptedRecordingRecoverer] recovered interrupted recording', {
                encounterUuid: encounter.getUuid(),
                recordedDurationMs: inspection.durationMs,
                recovery: inspection.recovery,
            });
        } catch (error: unknown) {
            this.logger.error('[InterruptedRecordingRecoverer] recovery failed', {
                encounterUuid: encounter.getUuid(),
                message: ErrorMessage.describe(error),
            });
        }
    }
}

Container.register(
    InterruptedRecordingRecoverer,
    () =>
        new InterruptedRecordingRecoverer(
            Container.get(AppLogger),
            Container.get(EncounterRepository),
            Container.get(ActiveRecordingTracker),
            Container.get(SecureRecordedAudioInspector),
        ),
);
