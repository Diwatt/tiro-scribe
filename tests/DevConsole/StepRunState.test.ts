jest.mock('expo-network', () => ({
    getNetworkStateAsync: jest.fn(async () => ({ isConnected: true, type: 'wifi' })),
    addNetworkStateListener: jest.fn(() => ({ remove: jest.fn() })),
}));

jest.mock('expo-intent-launcher', () => ({
    startActivityAsync: jest.fn(async () => undefined),
    ActivityAction: { VIEW: 'android.intent.action.VIEW' },
}));

import type { AppLogger } from '@/Core/AppLogger';
import type { Encounter } from '@/Entity/Encounter';
import { StepKey } from '@/Entity/Value/StepKey';
import { StepRunState } from '@/DevConsole/State/StepRunState';
import type { StepByStepRunner } from '@/DevConsole/StepRun/StepByStepRunner';
import type { StepGraph } from '@/Pipeline';
import type { EncounterRepository } from '@/Repository/EncounterRepository';
import type { QueueItemRepository } from '@/Repository/QueueItemRepository';

const logger = { debug: jest.fn(), error: jest.fn(), info: jest.fn(), warn: jest.fn() } as unknown as AppLogger;

const encounterOf = (uuid: string): Encounter =>
    ({
        getUuid: () => uuid,
        getTotalDuration: () => 60_000,
        getStatus: () => 'to_process',
    }) as unknown as Encounter;

interface Harness {
    state: StepRunState;
    runner: { runStep: jest.Mock; resumePipeline: jest.Mock };
    encounterRepository: { listAll: jest.Mock; findLatest: jest.Mock };
    logger: { error: jest.Mock };
}

const makeHarness = (encountersPerLoad: Encounter[][]): Harness => {
    let loadCount = 0;
    const runner = {
        runStep: jest.fn(async () => ({ stepKey: StepKey.Vad, durationMs: 12, summary: '2 phrase(s) · 2400 ms' })),
        resumePipeline: jest.fn(),
    };
    const encounterRepository = {
        listAll: jest.fn(async () => encountersPerLoad[Math.min(loadCount++, encountersPerLoad.length - 1)] ?? []),
        findLatest: jest.fn(async () => {
            const current = encountersPerLoad[Math.min(loadCount - 1, encountersPerLoad.length - 1)] ?? [];

            return current[0] ?? null;
        }),
    };
    const queueItemRepository = { findByEncounter: jest.fn(async () => []) };
    const graph = { getSteps: () => [{ key: StepKey.Vad }] };
    const state = new StepRunState(
        runner as unknown as StepByStepRunner,
        graph as unknown as StepGraph,
        encounterRepository as unknown as EncounterRepository,
        queueItemRepository as unknown as QueueItemRepository,
        logger,
    );

    return { state, runner, encounterRepository, logger: logger as unknown as Harness['logger'] };
};

describe('StepRunState', () => {
    it('shows an error on the row instead of silently ignoring a run without any encounter', async () => {
        const { state, runner, logger: log } = makeHarness([[]]);

        await state.load();
        await state.runStep(StepKey.Vad);

        expect(runner.runStep).not.toHaveBeenCalled();
        expect(log.error).toHaveBeenCalledWith('[StepRunState] step run without an encounter', { stepKey: StepKey.Vad });
        const row = state.state$.rows.get()[0];
        expect(row?.error).toContain('No encounter selected');
        expect(row?.isRunning).toBe(false);
    });

    it('refuses to resume the pipeline while a manual step is in flight', async () => {
        const encounter = encounterOf('enc-1');
        const { state, runner } = makeHarness([[encounter]]);
        let releaseRun: () => void = () => undefined;
        const runGate = new Promise<void>((resolve) => {
            releaseRun = resolve;
        });
        runner.runStep.mockImplementationOnce(async () => {
            await runGate;

            return { stepKey: StepKey.Asr, durationMs: 1, summary: '7 turn(s)' };
        });

        await state.load();
        const running = state.runStep(StepKey.Asr);
        state.resumePipeline();

        expect(runner.resumePipeline).not.toHaveBeenCalled();
        releaseRun();
        await running;
        state.resumePipeline();
        expect(runner.resumePipeline).toHaveBeenCalledTimes(1);
    });

    it('reloads the encounters once when the cached selection misses, then runs the step', async () => {
        const encounter = encounterOf('enc-1');
        const { state, runner } = makeHarness([[], [encounter]]);

        await state.load();
        await state.runStep(StepKey.Vad);

        expect(runner.runStep).toHaveBeenCalledWith(encounter, StepKey.Vad);
        const row = state.state$.rows.get()[0];
        expect(row?.summary).toContain('2 phrase(s)');
        expect(row?.error).toBeNull();
        expect(row?.isRunning).toBe(false);
        expect(state.state$.isPipelineHalted.get()).toBe(true);
    });
});
