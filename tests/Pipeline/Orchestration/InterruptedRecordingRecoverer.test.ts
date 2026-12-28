import type { AppLogger } from '@/Core/AppLogger';
import { RecoveryStatus } from '@/Entity';
import type { Encounter } from '@/Entity/Encounter';
import { EncounterStatus } from '@/Entity/Value/EncounterStatus';
import { RecordedAudioInspection } from '@/Pipeline/Recording/Value/RecordedAudioInspection';
import type { RecordedAudioInspector } from '@/Pipeline/Recording/RecordedAudioInspector';
import type { ActiveRecordingTracker } from '@/Pipeline/DeviceState/ActiveRecordingTracker';
import { InterruptedRecordingRecoverer } from '@/Pipeline/Orchestration/InterruptedRecordingRecoverer';
import type { EncounterRepository } from '@/Repository/EncounterRepository';

const makeLogger = (): AppLogger =>
    ({ debug: jest.fn(), error: jest.fn(), info: jest.fn(), warn: jest.fn() } as unknown as AppLogger);

const makeEncounter = (uuid: string, encryptedAudioPaths: string[]): Encounter =>
    ({ getUuid: () => uuid, getEncryptedAudioPaths: () => encryptedAudioPaths } as unknown as Encounter);

const makeRepository = (encounters: Encounter[]): EncounterRepository =>
    ({
        findByStatus: jest.fn(async (): Promise<Encounter[]> => encounters),
        markRecovered: jest.fn(async (): Promise<void> => {}),
    }) as unknown as EncounterRepository;

const makeRecordingStatus = (isLive: boolean): ActiveRecordingTracker =>
    ({ isRecordingInProgress: jest.fn((): boolean => isLive) }) as unknown as ActiveRecordingTracker;

const makeInspector = (durationMs: number, recovery: RecoveryStatus | null): RecordedAudioInspector =>
    ({ inspect: jest.fn(async (): Promise<RecordedAudioInspection> => new RecordedAudioInspection(durationMs, recovery)) });

const makeFailingInspector = (message: string): RecordedAudioInspector =>
    ({ inspect: jest.fn(async (): Promise<RecordedAudioInspection> => { throw new Error(message); }) });

describe('InterruptedRecordingRecoverer', () => {
    it('a crash-cut recording takes the real duration, the interruption signal and moves to ToProcess', async () => {
        const encounter = makeEncounter('uuid-crash', ['/audio/crash.dat']);
        const inspector = makeInspector(64_680, RecoveryStatus.Interrupted);
        const repository = makeRepository([encounter]);
        const recovery = new InterruptedRecordingRecoverer(makeLogger(), repository, makeRecordingStatus(false), inspector);

        await recovery.recoverInterruptedRecordings();

        expect(inspector.inspect).toHaveBeenCalledWith('/audio/crash.dat');
        expect(repository.markRecovered).toHaveBeenCalledWith(encounter, 64_680, RecoveryStatus.Interrupted);
    });

    it('a crash-cut stream that still ends clean carries no signal', async () => {
        const encounter = makeEncounter('uuid-clean', ['/audio/clean.dat']);
        const inspector = makeInspector(1_500, null);
        const repository = makeRepository([encounter]);
        const recovery = new InterruptedRecordingRecoverer(makeLogger(), repository, makeRecordingStatus(false), inspector);

        await recovery.recoverInterruptedRecordings();

        expect(repository.markRecovered).toHaveBeenCalledWith(encounter, 1_500, null);
    });

    it('a boot while a capture is live touches nothing: the encounter belongs to the running session', async () => {
        const encounter = makeEncounter('uuid-live', ['/audio/live.dat']);
        const logger = makeLogger();
        const inspector = makeInspector(64_680, RecoveryStatus.Interrupted);
        const repository = makeRepository([encounter]);
        const recovery = new InterruptedRecordingRecoverer(logger, repository, makeRecordingStatus(true), inspector);

        await recovery.recoverInterruptedRecordings();

        expect(inspector.inspect).not.toHaveBeenCalled();
        expect(repository.markRecovered).not.toHaveBeenCalled();
        expect(logger.info).toHaveBeenCalledWith('[InterruptedRecordingRecoverer] capture still live, recovery skipped');
    });

    it('a failed inspection logs and leaves the encounter untouched for the next boot', async () => {
        const encounter = makeEncounter('uuid-lost', ['/audio/lost.dat']);
        const logger = makeLogger();
        const inspector = makeFailingInspector('Encrypted file not found: /audio/lost.dat');
        const repository = makeRepository([encounter]);
        const recovery = new InterruptedRecordingRecoverer(logger, repository, makeRecordingStatus(false), inspector);

        await expect(recovery.recoverInterruptedRecordings()).resolves.toBeUndefined();

        expect(repository.markRecovered).not.toHaveBeenCalled();
        expect(logger.error).toHaveBeenCalledWith(
            '[InterruptedRecordingRecoverer] recovery failed',
            expect.objectContaining({ encounterUuid: 'uuid-lost' }),
        );
    });

    it('an encounter without an encrypted path inspects an empty path and fails cleanly', async () => {
        const encounter = makeEncounter('uuid-empty', []);
        const inspector = makeFailingInspector('Encrypted file not found: ');
        const repository = makeRepository([encounter]);
        const recovery = new InterruptedRecordingRecoverer(makeLogger(), repository, makeRecordingStatus(false), inspector);

        await recovery.recoverInterruptedRecordings();

        expect(inspector.inspect).toHaveBeenCalledWith('');
        expect(repository.markRecovered).not.toHaveBeenCalled();
    });
});
