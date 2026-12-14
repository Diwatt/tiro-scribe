/**
 * AudioDestroyer tests: the encrypted audio dies only once every queued pass
 * of the encounter completed — a waiting, running or failed pass keeps
 * the file, an empty or missing encounter never shreds anything, and one
 * failed shred is logged without re-throwing (the transcription must not pay
 * for the disk).
 */

import { SecureRecorder } from 'secure-recorder';
import type { AppLogger } from '@/Core/AppLogger';
import { CursorUnit } from '@/Entity/CursorUnit';
import { Encounter } from '@/Entity/Encounter';
import { EncounterStatus } from '@/Entity/EncounterStatus';
import { ExecutionMode } from '@/Entity/ExecutionMode';
import { QueueItem } from '@/Entity/QueueItem';
import { QueueItemStatus } from '@/Entity/QueueItemStatus';
import { StepKey } from '@/Entity/StepKey';
import { AudioDestroyer } from '@/Pipeline/Recording/AudioDestroyer';
import type { EncounterRepository } from '@/Repository/EncounterRepository';
import type { QueueItemRepository } from '@/Repository/QueueItemRepository';

jest.mock('secure-recorder', () => ({
    SecureRecorder: { destroy: jest.fn() },
}));

const makeLogger = (): AppLogger => ({ debug: jest.fn(), error: jest.fn(), info: jest.fn(), warn: jest.fn() } as unknown as AppLogger);

const makeEncounter = (audioPaths: readonly string[]): Encounter =>
    new Encounter({ uuid: 'encounter-1', encryptedAudioPaths: [...audioPaths] });

const makeQueueItem = (step: StepKey, status: QueueItemStatus): QueueItem => {
    const item = QueueItem.createForStep('encounter-1', 'recordings/one.dat', step, CursorUnit.Ms, ExecutionMode.Background);
    item.setStatus(status);

    return item;
};

const makeQueueItemRepository = (items: readonly QueueItem[]): QueueItemRepository =>
    ({ findByEncounter: jest.fn(async (): Promise<QueueItem[]> => [...items]) }) as unknown as QueueItemRepository;

const makeEncounterRepository = (encounter: Encounter | null): EncounterRepository =>
    ({
        findOne: jest.fn(async (): Promise<Encounter | null> => encounter),
        updateStatus: jest.fn(async (): Promise<void> => undefined),
    }) as unknown as EncounterRepository;

const completedChain = (): QueueItem[] => [
    makeQueueItem(StepKey.Vad, QueueItemStatus.Completed),
    makeQueueItem(StepKey.Segmenting, QueueItemStatus.Completed),
    makeQueueItem(StepKey.Asr, QueueItemStatus.Completed),
    makeQueueItem(StepKey.SpeakerAttribution, QueueItemStatus.Completed),
];

const destroyMock = () => SecureRecorder.destroy as jest.Mock;

describe('AudioDestroyer', () => {
    beforeEach(() => {
        destroyMock().mockReset();
        destroyMock().mockResolvedValue(undefined);
    });

    it('shreds every stored audio path once the whole pass chain is completed', async () => {
        const encounter = makeEncounter(['recordings/one.dat', 'recordings/two.dat']);
        const encounterRepository = makeEncounterRepository(encounter);
        const destroyer = new AudioDestroyer(makeQueueItemRepository(completedChain()), encounterRepository, makeLogger());

        await destroyer.destroyIfFullyProcessed('encounter-1');

        expect(destroyMock()).toHaveBeenCalledTimes(2);
        expect(destroyMock()).toHaveBeenNthCalledWith(1, 'recordings/one.dat');
        expect(destroyMock()).toHaveBeenNthCalledWith(2, 'recordings/two.dat');
    });

    it('moves the encounter to its terminal status before shredding the audio', async () => {
        const encounter = makeEncounter(['recordings/one.dat']);
        const encounterRepository = makeEncounterRepository(encounter);
        const destroyer = new AudioDestroyer(makeQueueItemRepository(completedChain()), encounterRepository, makeLogger());

        await destroyer.destroyIfFullyProcessed('encounter-1');

        expect(encounterRepository.updateStatus).toHaveBeenCalledWith(encounter, EncounterStatus.Completed);
        expect(encounterRepository.updateStatus).toHaveBeenCalledTimes(1);
    });

    it('never moves the status while one pass is still pending', async () => {
        const items = [
            ...completedChain().slice(0, 3),
            makeQueueItem(StepKey.SpeakerAttribution, QueueItemStatus.Pending),
        ];
        const encounterRepository = makeEncounterRepository(makeEncounter(['recordings/one.dat']));
        const destroyer = new AudioDestroyer(makeQueueItemRepository(items), encounterRepository, makeLogger());

        await destroyer.destroyIfFullyProcessed('encounter-1');

        expect(encounterRepository.updateStatus).not.toHaveBeenCalled();
    });

    it('keeps the audio while one pass is still pending', async () => {
        const items = [
            ...completedChain().slice(0, 3),
            makeQueueItem(StepKey.SpeakerAttribution, QueueItemStatus.Pending),
        ];
        const destroyer = new AudioDestroyer(
            makeQueueItemRepository(items),
            makeEncounterRepository(makeEncounter(['recordings/one.dat'])),
            makeLogger(),
        );

        await destroyer.destroyIfFullyProcessed('encounter-1');

        expect(destroyMock()).not.toHaveBeenCalled();
    });

    it('keeps the audio while one pass failed', async () => {
        const items: QueueItem[] = [
            makeQueueItem(StepKey.Vad, QueueItemStatus.Completed),
            makeQueueItem(StepKey.Segmenting, QueueItemStatus.Completed),
            makeQueueItem(StepKey.Asr, QueueItemStatus.Failed),
            makeQueueItem(StepKey.SpeakerAttribution, QueueItemStatus.Pending),
        ];
        const destroyer = new AudioDestroyer(
            makeQueueItemRepository(items),
            makeEncounterRepository(makeEncounter(['recordings/one.dat'])),
            makeLogger(),
        );

        await destroyer.destroyIfFullyProcessed('encounter-1');

        expect(destroyMock()).not.toHaveBeenCalled();
    });

    it('keeps the audio when the encounter has no queue item yet', async () => {
        const destroyer = new AudioDestroyer(
            makeQueueItemRepository([]),
            makeEncounterRepository(makeEncounter(['recordings/one.dat'])),
            makeLogger(),
        );

        await destroyer.destroyIfFullyProcessed('encounter-1');

        expect(destroyMock()).not.toHaveBeenCalled();
    });

    it('keeps the audio when the encounter row is missing', async () => {
        const destroyer = new AudioDestroyer(
            makeQueueItemRepository(completedChain()),
            makeEncounterRepository(null),
            makeLogger(),
        );

        await destroyer.destroyIfFullyProcessed('encounter-1');

        expect(destroyMock()).not.toHaveBeenCalled();
    });

    it('logs a failed shred and keeps going with the remaining paths', async () => {
        const logger = makeLogger();
        destroyMock().mockRejectedValueOnce(new Error('disk busy'));
        const encounter = makeEncounter(['recordings/one.dat', 'recordings/two.dat']);
        const destroyer = new AudioDestroyer(
            makeQueueItemRepository(completedChain()),
            makeEncounterRepository(encounter),
            logger,
        );

        await expect(destroyer.destroyIfFullyProcessed('encounter-1')).resolves.toBeUndefined();

        expect(destroyMock()).toHaveBeenCalledTimes(2);
        expect(logger.warn).toHaveBeenCalledWith('[AudioDestroyer] encrypted audio shred failed', {
            encounterUuid: 'encounter-1',
            message: 'disk busy',
        });
    });

    it('is idempotent across replays: a second pass over an already shredded path never throws', async () => {
        const encounter = makeEncounter(['recordings/one.dat']);
        const destroyer = new AudioDestroyer(
            makeQueueItemRepository(completedChain()),
            makeEncounterRepository(encounter),
            makeLogger(),
        );

        await destroyer.destroyIfFullyProcessed('encounter-1');
        await expect(destroyer.destroyIfFullyProcessed('encounter-1')).resolves.toBeUndefined();

        expect(destroyMock()).toHaveBeenCalledTimes(2);
    });
});
