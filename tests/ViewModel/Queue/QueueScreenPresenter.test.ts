jest.mock('@/Core/Container', () => ({
    Container: {
        register: jest.fn(),
        get: jest.fn(() => undefined),
    },
}));

import { Encounter } from '@/Entity/Encounter';
import { QueueItem } from '@/Entity/QueueItem';
import { QueueItemStatus } from '@/Entity/Value/QueueItemStatus';
import { StepKey } from '@/Entity/Value/StepKey';
import { EncounterProgress, EncounterProgressInput, EncounterReadiness, WaitReason } from '@/Pipeline';
import type { QueueFormatter } from '@/ViewModel/Queue/QueueFormatter';
import { QueueScreenPresenter } from '@/ViewModel/Queue/QueueScreenPresenter';
import { QueueContent } from '@/ViewModel/Queue/Value/QueueContent';
import { QueuedEncounterView } from '@/ViewModel/Queue/Value/QueuedEncounterView';
import { QueuedEncounterProgress } from '@/ViewModel/Queue/Value/QueuedEncounterProgress';
import { QueueBannerView, QueueStatusKind } from '@/ViewModel/Queue/Value/QueueBannerView';
import { RunningEncounterView } from '@/ViewModel/Queue/Value/RunningEncounterView';

const STATUS = new QueueBannerView(QueueStatusKind.Queued, 'Queued', 'detail');
const RUNNING = RunningEncounterView.create('4 Nov · 10:30', '52 min', 'Text · 50 %', [], 0.5, true, null);
const WAITING = new QueuedEncounterView('enc-b', '4 Nov · 10:30', '52 min · pending');

const pendingItems = (encounterId: string): QueueItem[] => [
    new QueueItem({ encounterId, step: StepKey.Asr, status: QueueItemStatus.Pending }),
];

const makeQueued = (encounterId: string, runningStep: StepKey | null = null): QueuedEncounterProgress =>
    new QueuedEncounterProgress(
        new Encounter({ therapistId: 'therapist-1', uuid: encounterId, totalDuration: 60_000 }),
        EncounterProgress.fromQueueItems(pendingItems(encounterId), new EncounterProgressInput(60_000, 0)),
        runningStep,
        EncounterReadiness.fromQueueItems(pendingItems(encounterId)),
    );

const makePresenter = () => {
    const queueFormatter = {
        getStatus: jest.fn(() => STATUS),
        getRunningEncounter: jest.fn(() => RUNNING),
        getWaitingEncounters: jest.fn(() => [WAITING]),
    };

    return { presenter: new QueueScreenPresenter(queueFormatter as unknown as QueueFormatter), queueFormatter };
};

describe('QueueScreenPresenter', () => {
    it('builds the view from the queue content and the charge state', () => {
        const { presenter, queueFormatter } = makePresenter();
        const running = makeQueued('enc-a', StepKey.Asr);
        const waiting = makeQueued('enc-b');

        const view = presenter.getView(new QueueContent(running, [waiting]), true);

        expect(view.status).toBe(STATUS);
        expect(view.nbQueuedEncounters).toBe(2);
        expect(view.overallProgress).toBe(0);
        expect(view.current).toBe(RUNNING);
        expect(view.next).toEqual([WAITING]);
        expect(queueFormatter.getStatus).toHaveBeenCalledWith(expect.any(QueueContent), true);
        expect(queueFormatter.getRunningEncounter).toHaveBeenCalledWith(running, false);
        expect(queueFormatter.getWaitingEncounters).toHaveBeenCalledWith([waiting]);
    });

    it('shows no running encounter on an empty or waiting-only queue', () => {
        const { presenter, queueFormatter } = makePresenter();
        const waiting = makeQueued('enc-b');

        const view = presenter.getView(new QueueContent(null, [waiting]), false);

        expect(view.current).toBeNull();
        expect(queueFormatter.getRunningEncounter).not.toHaveBeenCalled();
    });

    it('reads the running encounter as waiting for retry inside a failed-pass backoff', () => {
        const { presenter, queueFormatter } = makePresenter();
        const running = makeQueued('enc-a', StepKey.Asr);

        presenter.getView(new QueueContent(running, [], WaitReason.ProcessingFailed), false);

        expect(queueFormatter.getRunningEncounter).toHaveBeenCalledWith(running, true);
    });
});
