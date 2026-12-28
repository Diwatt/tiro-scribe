import { CursorUnit } from '@/Entity/Value/CursorUnit';
import { Encounter } from '@/Entity/Encounter';
import { QueueItem } from '@/Entity/QueueItem';
import { QueueItemStatus } from '@/Entity/Value/QueueItemStatus';
import { StepKey } from '@/Entity/Value/StepKey';
import { EncounterProgress, WaitReason } from '@/Pipeline';
import { QueuedEncounterProgress } from '@/State/Queue/Value/QueuedEncounterProgress';
import { QueueSnapshot } from '@/State/Queue/Value/QueueSnapshot';

const makeQueued = (isVadDone: boolean, runningStep: StepKey | null = null): QueuedEncounterProgress =>
    new QueuedEncounterProgress(
        new Encounter({ therapistId: 'therapist-1', totalDuration: 60_000 }),
        EncounterProgress.fromQueueItems(
            [
                new QueueItem({ encounterId: 'encounter-1',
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
        expect(new QueueSnapshot(makeQueued(false, StepKey.Vad), [makeQueued(false)]).getNbQueuedEncounters()).toBe(2);
    });

    it('counts only the waiting encounters when nothing runs', () => {
        expect(new QueueSnapshot(null, [makeQueued(false)]).getNbQueuedEncounters()).toBe(1);
    });

    it('averages the progress over every queued encounter', () => {
        expect(new QueueSnapshot(makeQueued(true, StepKey.Asr), [makeQueued(false)]).getOverallRatio()).toBe(0.5);
    });

    it('averages the waiting encounters when nothing runs', () => {
        expect(new QueueSnapshot(null, [makeQueued(true), makeQueued(true)]).getOverallRatio()).toBe(1);
    });

    it('reads no progress on an empty queue', () => {
        expect(QueueSnapshot.EMPTY.getOverallRatio()).toBe(0);
    });

    it('waits for a retry inside a failed pass backoff', () => {
        expect(new QueueSnapshot(null, [], WaitReason.ProcessingFailed).isWaitingForRetry()).toBe(true);
    });

    it('does not wait for a retry on another reason or none', () => {
        expect(new QueueSnapshot(null, [], WaitReason.ChargingRequired).isWaitingForRetry()).toBe(false);
        expect(new QueueSnapshot(null, []).isWaitingForRetry()).toBe(false);
    });
});
