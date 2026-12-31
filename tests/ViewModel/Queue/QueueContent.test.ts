import { CursorUnit } from '@/Entity/Value/CursorUnit';
import { Encounter } from '@/Entity/Encounter';
import { QueueItem } from '@/Entity/QueueItem';
import { QueueItemStatus } from '@/Entity/Value/QueueItemStatus';
import { StepKey } from '@/Entity/Value/StepKey';
import { EncounterProgress, EncounterProgressInput, EncounterReadiness, WaitReason } from '@/Pipeline';
import { QueuedEncounterProgress } from '@/ViewModel/Queue/Value/QueuedEncounterProgress';
import { QueueContent } from '@/ViewModel/Queue/Value/QueueContent';

const makeQueued = (isVadDone: boolean, runningStep: StepKey | null = null): QueuedEncounterProgress => {
    const items = [
        new QueueItem({
            encounterId: 'encounter-1',
            step: StepKey.Vad,
            cursorUnit: CursorUnit.Ms,
            status: isVadDone ? QueueItemStatus.Completed : QueueItemStatus.Pending,
        }),
    ];

    return new QueuedEncounterProgress(
        new Encounter({ therapistId: 'therapist-1', totalDuration: 60_000 }),
        EncounterProgress.fromQueueItems(items, new EncounterProgressInput(60_000, 0)),
        runningStep,
        EncounterReadiness.fromQueueItems(items),
    );
};

describe('QueuedEncounterProgress', () => {
    it('is running while the worker runs one of its steps', () => {
        expect(makeQueued(false, StepKey.Vad).isRunning()).toBe(true);
    });

    it('is not running while the worker is elsewhere', () => {
        expect(makeQueued(false).isRunning()).toBe(false);
    });
});

describe('QueueContent', () => {
    it('counts the running encounter with the waiting ones', () => {
        expect(new QueueContent(makeQueued(false, StepKey.Vad), [makeQueued(false)]).getNbQueuedEncounters()).toBe(2);
    });

    it('counts only the waiting encounters when nothing runs', () => {
        expect(new QueueContent(null, [makeQueued(false)]).getNbQueuedEncounters()).toBe(1);
    });

    it('averages the progress over every queued encounter', () => {
        expect(new QueueContent(makeQueued(true, StepKey.Asr), [makeQueued(false)]).getOverallRatio()).toBe(0.5);
    });

    it('averages the waiting encounters when nothing runs', () => {
        expect(new QueueContent(null, [makeQueued(true), makeQueued(true)]).getOverallRatio()).toBe(1);
    });

    it('reads no progress on an empty queue', () => {
        expect(QueueContent.EMPTY.getOverallRatio()).toBe(0);
    });

    it('waits for a retry inside a failed pass backoff', () => {
        expect(new QueueContent(null, [], WaitReason.ProcessingFailed).isWaitingForRetry()).toBe(true);
    });

    it('does not wait for a retry on another reason or none', () => {
        expect(new QueueContent(null, [], WaitReason.ChargingRequired).isWaitingForRetry()).toBe(false);
        expect(new QueueContent(null, []).isWaitingForRetry()).toBe(false);
    });
});
