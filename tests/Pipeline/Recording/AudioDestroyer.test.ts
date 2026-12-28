/**
 * AudioDestroyer tests: the encrypted audio dies as soon as every step that
 * reads the recording completed — a pending, running or failed audio pass keeps
 * the file — and the non-audio steps (the summary) never hold the release.
 * The encounter status is the worker's business here: the destroyer never
 * writes it. An empty or missing encounter never shreds anything, and one
 * failed shred is logged without re-throwing (the transcription must not pay
 * for the disk).
 */

import { SecureRecorder } from 'secure-recorder';
import type { AppLogger } from '@/Core/AppLogger';
import { CursorUnit } from '@/Entity/Value/CursorUnit';
import { Encounter } from '@/Entity/Encounter';
import { EncounterStatus } from '@/Entity/Value/EncounterStatus';
import { ExecutionMode } from '@/Entity/Value/ExecutionMode';
import { QueueItem } from '@/Entity/QueueItem';
import { QueueItemStatus } from '@/Entity/Value/QueueItemStatus';
import { StepKey } from '@/Entity/Value/StepKey';
import { AudioDestroyer } from '@/Pipeline/Recording/AudioDestroyer';
import { StepGraph } from '@/Pipeline/Orchestration/StepGraph';
import type { EncounterRepository } from '@/Repository/EncounterRepository';
import type { QueueItemRepository } from '@/Repository/QueueItemRepository';
import { FakeStep } from '../Step/StepTestHarness';

jest.mock('secure-recorder', () => ({
    SecureRecorder: { destroy: jest.fn() },
}));

const makeLogger = (): AppLogger => ({ debug: jest.fn(), error: jest.fn(), info: jest.fn(), warn: jest.fn() } as unknown as AppLogger);

const makeEncounter = (audioPaths: readonly string[]): Encounter =>
    new Encounter({ therapistId: 'therapist-1', uuid: 'encounter-1', encryptedAudioPaths: [...audioPaths] });

const makeQueueItem = (step: StepKey, status: QueueItemStatus): QueueItem => {
    const item = QueueItem.createForStep('encounter-1', 'recordings/one.dat', step, CursorUnit.Ms, ExecutionMode.Background);
    item.setStatus(status);

    return item;
};

/** The audio steps of a graph (vad, asr) plus the summary that never reads PCM. */
const makeGraph = (): StepGraph => {
    const vad = new FakeStep(StepKey.Vad, [], CursorUnit.Ms);
    vad.isAudioRequired = true;
    const asr = new FakeStep(StepKey.Asr, [StepKey.Vad], CursorUnit.SegmentIndex);
    asr.isAudioRequired = true;
    const summary = new FakeStep(StepKey.EncounterSummary, [StepKey.Asr], CursorUnit.BlockIndex);
    summary.isAudioRequired = false;

    return new StepGraph([vad, asr, summary]);
};

const makeQueueItemRepository = (items: readonly QueueItem[]): QueueItemRepository =>
    ({ findByEncounter: jest.fn(async (): Promise<QueueItem[]> => [...items]) }) as unknown as QueueItemRepository;

const makeEncounterRepository = (encounter: Encounter | null): EncounterRepository =>
    ({
        findOne: jest.fn(async (): Promise<Encounter | null> => encounter),
        updateStatus: jest.fn(async (): Promise<void> => undefined),
    }) as unknown as EncounterRepository;

const completedAudioChain = (): QueueItem[] => [
    makeQueueItem(StepKey.Vad, QueueItemStatus.Completed),
    makeQueueItem(StepKey.Asr, QueueItemStatus.Completed),
];

const destroyMock = () => SecureRecorder.destroy as jest.Mock;

describe('AudioDestroyer', () => {
    beforeEach(() => {
        destroyMock().mockReset();
        destroyMock().mockResolvedValue(undefined);
    });

    it('shreds every stored audio path once the audio steps completed', async () => {
        const encounter = makeEncounter(['recordings/one.dat', 'recordings/two.dat']);
        const destroyer = new AudioDestroyer(
            makeQueueItemRepository(completedAudioChain()),
            makeEncounterRepository(encounter),
            makeGraph(),
            makeLogger(),
        );

        await destroyer.destroyIfReleased('encounter-1');

        expect(destroyMock()).toHaveBeenCalledTimes(2);
        expect(destroyMock()).toHaveBeenNthCalledWith(1, 'recordings/one.dat');
        expect(destroyMock()).toHaveBeenNthCalledWith(2, 'recordings/two.dat');
    });

    it('releases the audio while the summary is still pending', async () => {
        const items = [...completedAudioChain(), makeQueueItem(StepKey.EncounterSummary, QueueItemStatus.Pending)];
        const destroyer = new AudioDestroyer(
            makeQueueItemRepository(items),
            makeEncounterRepository(makeEncounter(['recordings/one.dat'])),
            makeGraph(),
            makeLogger(),
        );

        await destroyer.destroyIfReleased('encounter-1');

        expect(destroyMock()).toHaveBeenCalledWith('recordings/one.dat');
    });

    it('releases the audio even when the summary failed', async () => {
        const items = [...completedAudioChain(), makeQueueItem(StepKey.EncounterSummary, QueueItemStatus.Failed)];
        const destroyer = new AudioDestroyer(
            makeQueueItemRepository(items),
            makeEncounterRepository(makeEncounter(['recordings/one.dat'])),
            makeGraph(),
            makeLogger(),
        );

        await destroyer.destroyIfReleased('encounter-1');

        expect(destroyMock()).toHaveBeenCalledWith('recordings/one.dat');
    });

    it('never writes the encounter status', async () => {
        const encounter = makeEncounter(['recordings/one.dat']);
        const encounterRepository = makeEncounterRepository(encounter);
        const destroyer = new AudioDestroyer(
            makeQueueItemRepository(completedAudioChain()),
            encounterRepository,
            makeGraph(),
            makeLogger(),
        );

        await destroyer.destroyIfReleased('encounter-1');

        expect(encounterRepository.updateStatus).not.toHaveBeenCalled();
        expect(encounter.getStatus()).not.toBe(EncounterStatus.Completed);
    });

    it('keeps the audio while one audio step is still pending', async () => {
        const items = [
            makeQueueItem(StepKey.Vad, QueueItemStatus.Completed),
            makeQueueItem(StepKey.Asr, QueueItemStatus.Pending),
            makeQueueItem(StepKey.EncounterSummary, QueueItemStatus.Completed),
        ];
        const destroyer = new AudioDestroyer(
            makeQueueItemRepository(items),
            makeEncounterRepository(makeEncounter(['recordings/one.dat'])),
            makeGraph(),
            makeLogger(),
        );

        await destroyer.destroyIfReleased('encounter-1');

        expect(destroyMock()).not.toHaveBeenCalled();
    });

    it('keeps the audio while one audio step failed', async () => {
        const items = [
            makeQueueItem(StepKey.Vad, QueueItemStatus.Completed),
            makeQueueItem(StepKey.Asr, QueueItemStatus.Failed),
            makeQueueItem(StepKey.EncounterSummary, QueueItemStatus.Completed),
        ];
        const destroyer = new AudioDestroyer(
            makeQueueItemRepository(items),
            makeEncounterRepository(makeEncounter(['recordings/one.dat'])),
            makeGraph(),
            makeLogger(),
        );

        await destroyer.destroyIfReleased('encounter-1');

        expect(destroyMock()).not.toHaveBeenCalled();
    });

    it('keeps the audio when an audio step has no queue item yet', async () => {
        const items = [makeQueueItem(StepKey.EncounterSummary, QueueItemStatus.Completed)];
        const destroyer = new AudioDestroyer(
            makeQueueItemRepository(items),
            makeEncounterRepository(makeEncounter(['recordings/one.dat'])),
            makeGraph(),
            makeLogger(),
        );

        await destroyer.destroyIfReleased('encounter-1');

        expect(destroyMock()).not.toHaveBeenCalled();
    });

    it('keeps the audio when the encounter has no queue item yet', async () => {
        const destroyer = new AudioDestroyer(
            makeQueueItemRepository([]),
            makeEncounterRepository(makeEncounter(['recordings/one.dat'])),
            makeGraph(),
            makeLogger(),
        );

        await destroyer.destroyIfReleased('encounter-1');

        expect(destroyMock()).not.toHaveBeenCalled();
    });

    it('keeps the audio when the encounter row is missing', async () => {
        const destroyer = new AudioDestroyer(
            makeQueueItemRepository(completedAudioChain()),
            makeEncounterRepository(null),
            makeGraph(),
            makeLogger(),
        );

        await destroyer.destroyIfReleased('encounter-1');

        expect(destroyMock()).not.toHaveBeenCalled();
    });

    it('logs a failed shred and keeps going with the remaining paths', async () => {
        const logger = makeLogger();
        destroyMock().mockRejectedValueOnce(new Error('disk busy'));
        const encounter = makeEncounter(['recordings/one.dat', 'recordings/two.dat']);
        const destroyer = new AudioDestroyer(
            makeQueueItemRepository(completedAudioChain()),
            makeEncounterRepository(encounter),
            makeGraph(),
            logger,
        );

        await expect(destroyer.destroyIfReleased('encounter-1')).resolves.toBeUndefined();

        expect(destroyMock()).toHaveBeenCalledTimes(2);
        expect(logger.warn).toHaveBeenCalledWith('[AudioDestroyer] encrypted audio shred failed', {
            encounterUuid: 'encounter-1',
            message: 'disk busy',
        });
    });

    it('is idempotent across replays: a second pass over an already shredded path never throws', async () => {
        const encounter = makeEncounter(['recordings/one.dat']);
        const destroyer = new AudioDestroyer(
            makeQueueItemRepository(completedAudioChain()),
            makeEncounterRepository(encounter),
            makeGraph(),
            makeLogger(),
        );

        await destroyer.destroyIfReleased('encounter-1');
        await expect(destroyer.destroyIfReleased('encounter-1')).resolves.toBeUndefined();

        expect(destroyMock()).toHaveBeenCalledTimes(2);
    });
});
