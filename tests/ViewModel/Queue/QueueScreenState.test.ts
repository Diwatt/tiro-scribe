jest.mock('@/Core/Container', () => ({
    Container: {
        register: jest.fn(),
        get: jest.fn(() => undefined),
    },
}));

import { observable } from '@legendapp/state';
import type { AppRouter } from '@/Core/AppRouter';
import { Encounter } from '@/Entity/Encounter';
import { QueueItem } from '@/Entity/QueueItem';
import { QueueItemStatus } from '@/Entity/Value/QueueItemStatus';
import { StepKey } from '@/Entity/Value/StepKey';
import { Routes } from '@/Navigation';
import { EncounterProgress, EncounterReadiness, WaitReason } from '@/Pipeline';
import type { DeviceMonitor } from '@/ViewModel/Device/DeviceMonitor';
import type { QueueState } from '@/ViewModel/Queue/QueueState';
import { QueueContent } from '@/ViewModel/Queue/Value/QueueContent';
import { QueuedEncounterProgress } from '@/ViewModel/Queue/Value/QueuedEncounterProgress';
import { QueuedEncounter } from '@/ViewModel/Queue/Value/QueuedEncounter';
import type { QueueFormatter } from '@/ViewModel/Queue/QueueFormatter';
import { QueueStatus, QueueStatusKind } from '@/ViewModel/Queue/Value/QueueStatus';
import { RunningEncounter } from '@/ViewModel/Queue/Value/RunningEncounter';
import { QueueScreenState } from '@/ViewModel/Queue/QueueScreenState';

const STATUS = new QueueStatus(QueueStatusKind.Queued, 'Queued', 'detail');
const RUNNING = RunningEncounter.create('4 Nov · 10:30', '52 min', 'Text · 50 %', [], 0.5, true, null);
const WAITING = new QueuedEncounter('enc-b', '4 Nov · 10:30', '52 min · pending');

const readableItems = (encounterId: string): QueueItem[] => [
    new QueueItem({ encounterId, step: StepKey.Asr, status: QueueItemStatus.Completed }),
    new QueueItem({ encounterId, step: StepKey.SpeakerAttribution, status: QueueItemStatus.Completed }),
];
const pendingItems = (encounterId: string): QueueItem[] => [
    new QueueItem({ encounterId, step: StepKey.Asr, status: QueueItemStatus.Pending }),
];

const makeQueued = (encounterId: string, items: QueueItem[], runningStep: StepKey | null = null): QueuedEncounterProgress =>
    new QueuedEncounterProgress(
        new Encounter({ therapistId: 'therapist-1', uuid: encounterId, totalDuration: 60_000 }),
        EncounterProgress.fromQueueItems(items, 60_000, 0),
        runningStep,
        EncounterReadiness.fromQueueItems(items),
    );

const makeState = (options: { content?: QueueContent; isCharging?: boolean } = {}) => {
    const queue$ = observable(options.content ?? new QueueContent(null, []));
    const isCharging = observable(options.isCharging ?? false);
    const appRouter = { back: jest.fn(), open: jest.fn() };
    const presenter = {
        getStatus: jest.fn(() => STATUS),
        getRunningEncounter: jest.fn(() => RUNNING),
        getWaitingEncounters: jest.fn(() => [WAITING]),
    };
    const state = new QueueScreenState(
        appRouter as unknown as AppRouter,
        { queue$ } as unknown as QueueState,
        { isCharging } as unknown as DeviceMonitor,
        presenter as unknown as QueueFormatter,
    );

    return { state, queue$, isCharging, appRouter, presenter };
};

describe('QueueScreenState', () => {
    it('builds the initial view from the live queue and the charge state', () => {
        const running = makeQueued('enc-a', pendingItems('enc-a'), StepKey.Asr);
        const waiting = makeQueued('enc-b', pendingItems('enc-b'));
        const { state, presenter } = makeState({ content: new QueueContent(running, [waiting]) });

        const view = state.view$.get();
        expect(view.status).toBe(STATUS);
        expect(view.nbQueuedEncounters).toBe(2);
        expect(view.current).toBe(RUNNING);
        expect(view.next).toEqual([WAITING]);
        expect(presenter.getStatus).toHaveBeenCalledWith(expect.any(QueueContent), false);
        expect(presenter.getRunningEncounter).toHaveBeenCalledWith(running, false);
        expect(presenter.getWaitingEncounters).toHaveBeenCalledWith([waiting]);
    });

    it('shows no running encounter on an empty or waiting-only queue', () => {
        const waiting = makeQueued('enc-b', pendingItems('enc-b'));
        const { state, presenter } = makeState({ content: new QueueContent(null, [waiting]) });

        expect(state.view$.get().current).toBeNull();
        expect(presenter.getRunningEncounter).not.toHaveBeenCalled();
    });

    it('reads the running encounter as waiting for retry inside a failed-pass backoff', () => {
        const running = makeQueued('enc-a', pendingItems('enc-a'), StepKey.Asr);
        const { presenter } = makeState({
            content: new QueueContent(running, [], WaitReason.ProcessingFailed),
        });

        expect(presenter.getRunningEncounter).toHaveBeenCalledWith(running, true);
    });

    it('republishes when the queue changes', () => {
        const { state, queue$, presenter } = makeState();
        const before = state.view$.get();

        queue$.set(new QueueContent(null, [makeQueued('enc-b', pendingItems('enc-b'))]));

        expect(state.view$.get()).not.toBe(before);
        expect(state.view$.get().nbQueuedEncounters).toBe(1);
        expect(presenter.getStatus).toHaveBeenCalledTimes(2);
    });

    it('republishes when the device charge changes', () => {
        const { state, isCharging, presenter } = makeState();

        isCharging.set(true);

        expect(presenter.getStatus).toHaveBeenLastCalledWith(expect.any(QueueContent), true);
        expect(state.view$.get().status).toBe(STATUS);
    });

    it('stops republishing once disposed', () => {
        const { state, queue$, isCharging, presenter } = makeState();
        const before = state.view$.get();

        state.dispose();
        queue$.set(new QueueContent(null, [makeQueued('enc-b', pendingItems('enc-b'))]));
        isCharging.set(true);

        expect(state.view$.get()).toBe(before);
        expect(presenter.getStatus).toHaveBeenCalledTimes(1);
    });

    it('goes back on demand', () => {
        const { state, appRouter } = makeState();

        state.goBack();

        expect(appRouter.back).toHaveBeenCalledTimes(1);
    });

    it('opens the analysis follow-up of a queued encounter not readable yet', () => {
        const waiting = makeQueued('enc-b', pendingItems('enc-b'));
        const { state, appRouter } = makeState({ content: new QueueContent(null, [waiting]) });

        state.openEncounter('enc-b');

        expect(appRouter.open).toHaveBeenCalledWith(Routes.ANALYSIS, { encounterUuid: 'enc-b' });
    });

    it('opens the transcript of a queued encounter once it is readable', () => {
        const running = makeQueued('enc-a', readableItems('enc-a'), StepKey.Asr);
        const { state, appRouter } = makeState({ content: new QueueContent(running, []) });

        state.openEncounter('enc-a');

        expect(appRouter.open).toHaveBeenCalledWith(Routes.ENCOUNTER, { encounterUuid: 'enc-a' });
    });

    it('opens an unknown encounter on its analysis follow-up', () => {
        const { state, appRouter } = makeState();

        state.openEncounter('enc-missing');

        expect(appRouter.open).toHaveBeenCalledWith(Routes.ANALYSIS, { encounterUuid: 'enc-missing' });
    });

    it('opens the running encounter through the same readable rule', () => {
        const running = makeQueued('enc-a', readableItems('enc-a'), StepKey.Asr);
        const { state, appRouter } = makeState({ content: new QueueContent(running, []) });

        state.openCurrent();

        expect(appRouter.open).toHaveBeenCalledWith(Routes.ENCOUNTER, { encounterUuid: 'enc-a' });
    });

    it('opens the running encounter on its analysis follow-up while it is not readable', () => {
        const running = makeQueued('enc-a', pendingItems('enc-a'), StepKey.Asr);
        const { state, appRouter } = makeState({ content: new QueueContent(running, []) });

        state.openCurrent();

        expect(appRouter.open).toHaveBeenCalledWith(Routes.ANALYSIS, { encounterUuid: 'enc-a' });
    });

    it('opens nothing when no encounter runs', () => {
        const { state, appRouter } = makeState();

        state.openCurrent();

        expect(appRouter.open).not.toHaveBeenCalled();
    });
});
