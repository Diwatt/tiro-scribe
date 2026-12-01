import { CursorUnit } from '@/Entity/CursorUnit';
import { Encounter } from '@/Entity/Encounter';
import { QueueItem } from '@/Entity/QueueItem';
import { QueueItemStatus } from '@/Entity/QueueItemStatus';
import { StepKey } from '@/Entity/StepKey';
import { EncounterProgress } from '@/Pipeline';
import { QueuedEncounterProgress } from '@/State/QueuedEncounterProgress';
import { QueueSnapshot } from '@/State/QueueSnapshot';

const makeQueued = (isVadDone: boolean, runningStep: StepKey | null = null): QueuedEncounterProgress =>
    new QueuedEncounterProgress(
        new Encounter({ totalDuration: 60_000 }),
        EncounterProgress.fromQueueItems(
            [
                new QueueItem({
                    step: StepKey.Vad,
                    cursorUnit: CursorUnit.Ms,
                    status: isVadDone ? QueueItemStatus.Completed : QueueItemStatus.Pending,
                }),
            ],
            60_000,
            0,
        ),
        runningStep,
    );

describe('QueuedEncounterProgress', () => {
    it('is running while the worker runs one of its steps', () => {
        expect(makeQueued(false, StepKey.Vad).isRunning()).toBe(true);
    });

    it('is not running while the worker is elsewhere', () => {
        expect(makeQueued(false).isRunning()).toBe(false);
    });
});

describe('QueueSnapshot', () => {
    it('counts the running encounter with the waiting ones', () => {
        expect(new QueueSnapshot(makeQueued(false, StepKey.Vad), [makeQueued(false)], false).getNbQueuedEncounters()).toBe(2);
    });

    it('counts only the waiting encounters when nothing runs', () => {
        expect(new QueueSnapshot(null, [makeQueued(false)], false).getNbQueuedEncounters()).toBe(1);
    });

    it('averages the progress over every queued encounter', () => {
        expect(new QueueSnapshot(makeQueued(true, StepKey.Asr), [makeQueued(false)], true).getOverallRatio()).toBe(0.5);
    });

    it('averages the waiting encounters when nothing runs', () => {
        expect(new QueueSnapshot(null, [makeQueued(true), makeQueued(true)], true).getOverallRatio()).toBe(1);
    });

    it('reads no progress on an empty queue', () => {
        expect(QueueSnapshot.EMPTY.getOverallRatio()).toBe(0);
    });

    it('carries the retry flag the state read and defaults to none', () => {
        expect(new QueueSnapshot(null, [], false, true).isWaitingForRetry).toBe(true);
        expect(new QueueSnapshot(null, [], false).isWaitingForRetry).toBe(false);
    });
});
