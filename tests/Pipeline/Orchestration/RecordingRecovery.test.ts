import type { AppLogger } from '@/Core/AppLogger';
import type { Encounter } from '@/Entity/Encounter';
import { EncounterStatus } from '@/Entity/EncounterStatus';
import type { RecordingStatus } from '@/Pipeline/DeviceState/RecordingStatus';
import { RecordingRecovery } from '@/Pipeline/Orchestration/RecordingRecovery';
import type { EncounterRepository } from '@/Repository/EncounterRepository';

const makeLogger = (): AppLogger =>
    ({ debug: jest.fn(), error: jest.fn(), info: jest.fn(), warn: jest.fn() } as unknown as AppLogger);

const makeEncounter = (uuid: string, encryptedAudioPaths: string[]): Encounter =>
    ({ getUuid: () => uuid, getEncryptedAudioPaths: () => encryptedAudioPaths } as unknown as Encounter);

const makeRepository = (encounters: Encounter[]): EncounterRepository =>
    ({
        findByStatus: jest.fn(async (): Promise<Encounter[]> => encounters),
        updateStatus: jest.fn(async (): Promise<void> => {}),
    }) as unknown as EncounterRepository;

const makeRecordingStatus = (isLive: boolean): RecordingStatus =>
    ({ isRecordingInProgress: jest.fn((): boolean => isLive) }) as unknown as RecordingStatus;

describe('RecordingRecovery', () => {
    it('a crashed recording takes the measured duration and moves to ToProcess', async () => {
        const encounter = makeEncounter('uuid-crash', ['/audio/crash.dat']);
        const measureRecordedAudio = jest.fn(async (): Promise<number> => 64_680);
        const repository = makeRepository([encounter]);
        const recovery = new RecordingRecovery(makeLogger(), repository, makeRecordingStatus(false), measureRecordedAudio);

        await recovery.recoverInterruptedRecordings();

        expect(measureRecordedAudio).toHaveBeenCalledWith('/audio/crash.dat');
        expect(repository.updateStatus).toHaveBeenCalledWith(encounter, EncounterStatus.ToProcess, 64_680);
    });

    it('a crashed paused recording takes the measured duration too: the native session is gone', async () => {
        const encounter = makeEncounter('uuid-paused', ['/audio/paused.dat']);
        const measureRecordedAudio = jest.fn(async (): Promise<number> => 1_500);
        const repository = makeRepository([encounter]);
        const recovery = new RecordingRecovery(makeLogger(), repository, makeRecordingStatus(false), measureRecordedAudio);

        await recovery.recoverInterruptedRecordings();

        expect(repository.updateStatus).toHaveBeenCalledWith(encounter, EncounterStatus.ToProcess, 1_500);
    });

    it('a boot while a capture is live touches nothing: the encounter belongs to the running session', async () => {
        const encounter = makeEncounter('uuid-live', ['/audio/live.dat']);
        const logger = makeLogger();
        const measureRecordedAudio = jest.fn(async (): Promise<number> => 64_680);
        const repository = makeRepository([encounter]);
        const recovery = new RecordingRecovery(logger, repository, makeRecordingStatus(true), measureRecordedAudio);

        await recovery.recoverInterruptedRecordings();

        expect(measureRecordedAudio).not.toHaveBeenCalled();
        expect(repository.updateStatus).not.toHaveBeenCalled();
        expect(logger.info).toHaveBeenCalledWith('[RecordingRecovery] capture still live, recovery skipped');
    });

    it('a failed measurement logs and leaves the encounter untouched for the next boot', async () => {
        const encounter = makeEncounter('uuid-lost', ['/audio/lost.dat']);
        const logger = makeLogger();
        const measureRecordedAudio = jest.fn(async (): Promise<number> => {
            throw new Error('Encrypted file not found: /audio/lost.dat');
        });
        const repository = makeRepository([encounter]);
        const recovery = new RecordingRecovery(logger, repository, makeRecordingStatus(false), measureRecordedAudio);

        await expect(recovery.recoverInterruptedRecordings()).resolves.toBeUndefined();

        expect(repository.updateStatus).not.toHaveBeenCalled();
        expect(logger.error).toHaveBeenCalledWith(
            '[RecordingRecovery] recovery failed',
            expect.objectContaining({ encounterUuid: 'uuid-lost' }),
        );
    });

    it('an encounter without an encrypted path measures an empty path and fails cleanly', async () => {
        const encounter = makeEncounter('uuid-empty', []);
        const measureRecordedAudio = jest.fn(async (): Promise<number> => {
            throw new Error('Encrypted file not found: ');
        });
        const repository = makeRepository([encounter]);
        const recovery = new RecordingRecovery(makeLogger(), repository, makeRecordingStatus(false), measureRecordedAudio);

        await recovery.recoverInterruptedRecordings();

        expect(measureRecordedAudio).toHaveBeenCalledWith('');
        expect(repository.updateStatus).not.toHaveBeenCalled();
    });
});
