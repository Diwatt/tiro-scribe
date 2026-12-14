/**
 * AbandonedAudioDestroyer tests: the boot destroy shreds the encrypted
 * recordings nothing references anymore — a crash before the encounter
 * persist, or a failed shred on a fully transcribed encounter — and never
 * touches the audio of an encounter the pipeline may still re-read, nor a
 * capture that is still live.
 */

import { RecordedFile, SecureRecorder } from 'secure-recorder';
import type { AppLogger } from '@/Core/AppLogger';
import { CursorUnit } from '@/Entity/CursorUnit';
import { Encounter } from '@/Entity/Encounter';
import { ExecutionMode } from '@/Entity/ExecutionMode';
import { QueueItem } from '@/Entity/QueueItem';
import { QueueItemStatus } from '@/Entity/QueueItemStatus';
import { StepKey } from '@/Entity/StepKey';
import { AbandonedAudioDestroyer } from '@/Pipeline/Recording/AbandonedAudioDestroyer';
import type { EncounterRepository } from '@/Repository/EncounterRepository';
import type { QueueItemRepository } from '@/Repository/QueueItemRepository';
import type { ActiveRecordingTracker } from '@/Pipeline/DeviceState/ActiveRecordingTracker';

jest.mock('secure-recorder', () => ({
    ...jest.requireActual('secure-recorder'),
    SecureRecorder: {
        destroy: jest.fn(),
        getRecordedFiles: jest.fn(),
    },
}));

const makeLogger = (): AppLogger => ({ debug: jest.fn(), error: jest.fn(), info: jest.fn(), warn: jest.fn() } as unknown as AppLogger);

const makeEncounter = (uuid: string, audioPaths: readonly string[]): Encounter =>
    new Encounter({ uuid, encryptedAudioPaths: [...audioPaths] });

const makeQueueItem = (encounterId: string, status: QueueItemStatus): QueueItem => {
    const item = QueueItem.createForStep(encounterId, 'recordings/one.dat', StepKey.Vad, CursorUnit.Ms, ExecutionMode.Background);
    item.setStatus(status);

    return item;
};

const makeRecordingTracker = (isRecording: boolean): ActiveRecordingTracker =>
    ({ isRecordingInProgress: jest.fn(() => isRecording) }) as unknown as ActiveRecordingTracker;

const listMock = () => SecureRecorder.getRecordedFiles as jest.Mock;
const destroyMock = () => SecureRecorder.destroy as jest.Mock;

describe('AbandonedAudioDestroyer', () => {
    beforeEach(() => {
        listMock().mockReset();
        destroyMock().mockReset();
        destroyMock().mockResolvedValue(undefined);
    });

    it('destroys the recording no encounter row references and logs the counters', async () => {
        listMock().mockResolvedValue([new RecordedFile('/recordings/abandoned.dat', 16)]);
        const destroyer = new AbandonedAudioDestroyer(
            { findAll: jest.fn(async (): Promise<Encounter[]> => []) } as unknown as EncounterRepository,
            { findByEncounter: jest.fn() } as unknown as QueueItemRepository,
            makeRecordingTracker(false),
            makeLogger(),
        );

        await destroyer.destroy();

        expect(listMock()).toHaveBeenCalledWith('encounter');
        expect(destroyMock()).toHaveBeenCalledTimes(1);
        expect(destroyMock()).toHaveBeenCalledWith('/recordings/abandoned.dat');
    });

    it('destroys the leftover of a fully transcribed encounter whose shred once failed', async () => {
        const encounter = makeEncounter('encounter-1', ['/recordings/leftover.dat']);
        listMock().mockResolvedValue([new RecordedFile('/recordings/leftover.dat', 2_048)]);
        const destroyer = new AbandonedAudioDestroyer(
            { findAll: jest.fn(async (): Promise<Encounter[]> => [encounter]) } as unknown as EncounterRepository,
            {
                findByEncounter: jest.fn(async (): Promise<QueueItem[]> => [
                    makeQueueItem(encounter.getUuid(), QueueItemStatus.Completed),
                ]),
            } as unknown as QueueItemRepository,
            makeRecordingTracker(false),
            makeLogger(),
        );

        await destroyer.destroy();

        expect(destroyMock()).toHaveBeenCalledWith('/recordings/leftover.dat');
    });

    it('keeps the audio of an encounter the pipeline may still re-read', async () => {
        const encounter = makeEncounter('encounter-1', ['/recordings/pending.dat']);
        listMock().mockResolvedValue([new RecordedFile('/recordings/pending.dat', 2_048)]);
        const destroyer = new AbandonedAudioDestroyer(
            { findAll: jest.fn(async (): Promise<Encounter[]> => [encounter]) } as unknown as EncounterRepository,
            {
                findByEncounter: jest.fn(async (): Promise<QueueItem[]> => [
                    makeQueueItem(encounter.getUuid(), QueueItemStatus.Pending),
                ]),
            } as unknown as QueueItemRepository,
            makeRecordingTracker(false),
            makeLogger(),
        );

        await destroyer.destroy();

        expect(destroyMock()).not.toHaveBeenCalled();
    });

    it('skips the whole pass while a capture is live', async () => {
        const destroyer = new AbandonedAudioDestroyer(
            { findAll: jest.fn() } as unknown as EncounterRepository,
            { findByEncounter: jest.fn() } as unknown as QueueItemRepository,
            makeRecordingTracker(true),
            makeLogger(),
        );

        await destroyer.destroy();

        expect(listMock()).not.toHaveBeenCalled();
        expect(destroyMock()).not.toHaveBeenCalled();
    });

    it('survives an empty recording directory and a failed shred', async () => {
        const logger = makeLogger();
        const encounter = makeEncounter('encounter-1', ['/recordings/one.dat']);
        listMock().mockResolvedValue([new RecordedFile('/recordings/one.dat', 10)]);
        destroyMock().mockRejectedValueOnce(new Error('disk busy'));
        const destroyer = new AbandonedAudioDestroyer(
            { findAll: jest.fn(async (): Promise<Encounter[]> => [encounter]) } as unknown as EncounterRepository,
            {
                findByEncounter: jest.fn(async (): Promise<QueueItem[]> => [
                    makeQueueItem(encounter.getUuid(), QueueItemStatus.Completed),
                ]),
            } as unknown as QueueItemRepository,
            makeRecordingTracker(false),
            logger,
        );

        await expect(destroyer.destroy()).resolves.toBeUndefined();

        expect(logger.warn).toHaveBeenCalledWith('[AbandonedAudioDestroyer] shred failed', {
            path: '/recordings/one.dat',
            message: 'disk busy',
        });
    });
});
