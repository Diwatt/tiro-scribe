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
import { RoutePath } from '@/Navigation';
import { EncounterProgress, EncounterProgressInput, EncounterReadiness } from '@/Pipeline';
import type { DeviceMonitor } from '@/ViewModel/Device/DeviceMonitor';
import type { QueueState } from '@/ViewModel/Queue/QueueState';
import { QueueContent } from '@/ViewModel/Queue/Value/QueueContent';
import { QueuedEncounterProgress } from '@/ViewModel/Queue/Value/QueuedEncounterProgress';
import { QueueScreenView } from '@/ViewModel/Queue/Value/QueueScreenView';
import type { QueueScreenPresenter } from '@/ViewModel/Queue/QueueScreenPresenter';
import { QueueScreenState } from '@/ViewModel/Queue/QueueScreenState';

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
        EncounterProgress.fromQueueItems(items, new EncounterProgressInput(60_000, 0)),
        runningStep,
        EncounterReadiness.fromQueueItems(items),
    );

const makeState = (options: { content?: QueueContent; isCharging?: boolean } = {}) => {
    const queue$ = observable(options.content ?? new QueueContent(null, []));
    const isCharging = observable(options.isCharging ?? false);
    const appRouter = { back: jest.fn(), open: jest.fn() };
    const presenter = {
        getView: jest.fn(() => new QueueScreenView(null, 0, 0, null, [])),
    };
    const state = new QueueScreenState(
        appRouter as unknown as AppRouter,
        { queue$ } as unknown as QueueState,
        { isCharging$: isCharging } as unknown as DeviceMonitor,
        presenter as unknown as QueueScreenPresenter,
    );

    return { state, queue$, isCharging, appRouter, presenter };
};

describe('QueueScreenState', () => {
    it('builds the initial view from the live queue and the charge state', () => {
        const running = makeQueued('enc-a', pendingItems('enc-a'), StepKey.Asr);
        const waiting = makeQueued('enc-b', pendingItems('enc-b'));
        const content = new QueueContent(running, [waiting]);
        const { state, presenter } = makeState({ content });

        expect(state.view$.get()).toBeInstanceOf(QueueScreenView);
        expect(presenter.getView).toHaveBeenCalledWith(content, false);
    });

    it('republishes when the queue changes', () => {
        const { state, queue$, presenter } = makeState();
        const before = state.view$.get();

        queue$.set(new QueueContent(null, [makeQueued('enc-b', pendingItems('enc-b'))]));

        expect(state.view$.get()).not.toBe(before);
        expect(presenter.getView).toHaveBeenCalledTimes(2);
    });

    it('republishes when the device charge changes', () => {
        const { state, isCharging, presenter } = makeState();

        isCharging.set(true);

        expect(presenter.getView).toHaveBeenLastCalledWith(expect.any(QueueContent), true);
        expect(state.view$.get()).toBeInstanceOf(QueueScreenView);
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

        expect(appRouter.open).toHaveBeenCalledWith(RoutePath.ANALYSIS, { encounterUuid: 'enc-b' });
    });

    it('opens the transcript of a queued encounter once it is readable', () => {
        const running = makeQueued('enc-a', readableItems('enc-a'), StepKey.Asr);
        const { state, appRouter } = makeState({ content: new QueueContent(running, []) });

        state.openEncounter('enc-a');

        expect(appRouter.open).toHaveBeenCalledWith(RoutePath.ENCOUNTER, { encounterUuid: 'enc-a' });
    });

    it('opens an unknown encounter on its analysis follow-up', () => {
        const { state, appRouter } = makeState();

        state.openEncounter('enc-missing');

        expect(appRouter.open).toHaveBeenCalledWith(RoutePath.ANALYSIS, { encounterUuid: 'enc-missing' });
    });

    it('opens the running encounter through the same readable rule', () => {
        const running = makeQueued('enc-a', readableItems('enc-a'), StepKey.Asr);
        const { state, appRouter } = makeState({ content: new QueueContent(running, []) });

        state.openCurrent();

        expect(appRouter.open).toHaveBeenCalledWith(RoutePath.ENCOUNTER, { encounterUuid: 'enc-a' });
    });

    it('opens the running encounter on its analysis follow-up while it is not readable', () => {
        const running = makeQueued('enc-a', pendingItems('enc-a'), StepKey.Asr);
        const { state, appRouter } = makeState({ content: new QueueContent(running, []) });

        state.openCurrent();

        expect(appRouter.open).toHaveBeenCalledWith(RoutePath.ANALYSIS, { encounterUuid: 'enc-a' });
    });

    it('opens nothing when no encounter runs', () => {
        const { state, appRouter } = makeState();

        state.openCurrent();

        expect(appRouter.open).not.toHaveBeenCalled();
    });
});
