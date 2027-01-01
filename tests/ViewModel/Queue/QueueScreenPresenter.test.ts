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
import { EncounterProgress, EncounterProgressInput, EncounterReadiness } from '@/Pipeline';
import type { QueueFormatter } from '@/ViewModel/Queue/QueueFormatter';
import { QueueScreenPresenter } from '@/ViewModel/Queue/QueueScreenPresenter';
import { QueueContent } from '@/ViewModel/Queue/Value/QueueContent';
import { QueuedEncounterView } from '@/ViewModel/Queue/Value/QueuedEncounterView';
import { QueuedEncounterProgress } from '@/ViewModel/Queue/Value/QueuedEncounterProgress';
import { QueueBannerView, QueueStatusKind } from '@/ViewModel/Queue/Value/QueueBannerView';

const STATUS = new QueueBannerView(QueueStatusKind.Queued, 'Queued', 'detail');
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
        getWaitingStatus: jest.fn(() => STATUS),
        getWaitingEncounters: jest.fn(() => [WAITING]),
    };

    return { presenter: new QueueScreenPresenter(queueFormatter as unknown as QueueFormatter), queueFormatter };
};

describe('QueueScreenPresenter', () => {
    it('lists the waiting encounters only, and why they wait', () => {
        const { presenter, queueFormatter } = makePresenter();
        const waiting = makeQueued('enc-b');
        const content = new QueueContent(makeQueued('enc-a', StepKey.Asr), [waiting]);

        const view = presenter.getView(content, true);

        expect(view.status).toBe(STATUS);
        expect(view.waiting).toEqual([WAITING]);
        expect(queueFormatter.getWaitingStatus).toHaveBeenCalledWith(content, true);
        expect(queueFormatter.getWaitingEncounters).toHaveBeenCalledWith([waiting]);
    });
});
