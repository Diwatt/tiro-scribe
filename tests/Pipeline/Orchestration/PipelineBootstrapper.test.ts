/**
 * PipelineBootstrapper tests: the boot steps run in one order — the crashed
 * recordings recover first, then the queue backfill, then the step
 * invalidation, and the abandoned audio destroyed last (an invalidated
 * encounter may still need its audio).
 */

import { PipelineBootstrapper } from '@/Pipeline/Orchestration/PipelineBootstrapper';
import type { AppLogger } from '@/Core/AppLogger';

const makeLogger = (): AppLogger => ({ debug: jest.fn(), error: jest.fn(), info: jest.fn(), warn: jest.fn() } as unknown as AppLogger);

const makeBootstrapper = (): {
    bootstrapper: PipelineBootstrapper;
    calls: Record<string, jest.Mock>;
} => {
    const calls = {
        recovery: jest.fn(),
        queue: jest.fn(),
        invalidator: jest.fn(),
        destroy: jest.fn(),
    };

    return {
        bootstrapper: new PipelineBootstrapper(
            { recoverInterruptedRecordings: calls.recovery } as never,
            { ensureQueueForEveryEncounter: calls.queue } as never,
            { invalidateOutdatedSteps: calls.invalidator } as never,
            { destroy: calls.destroy } as never,
            makeLogger(),
        ),
        calls,
    };
};

describe('PipelineBootstrapper', () => {
    it('runs the recovery, the queue backfill, the invalidation then the boot destroy', async () => {
        const { bootstrapper, calls } = makeBootstrapper();

        await bootstrapper.run();

        expect(calls.recovery).toHaveBeenCalledTimes(1);
        expect(calls.queue).toHaveBeenCalledTimes(1);
        expect(calls.invalidator).toHaveBeenCalledTimes(1);
        expect(calls.destroy).toHaveBeenCalledTimes(1);
        expect(calls.destroy.mock.invocationCallOrder[0]).toBeGreaterThan(calls.invalidator.mock.invocationCallOrder[0]);
        expect(calls.destroy.mock.invocationCallOrder[0]).toBeGreaterThan(calls.queue.mock.invocationCallOrder[0]);
        expect(calls.destroy.mock.invocationCallOrder[0]).toBeGreaterThan(calls.recovery.mock.invocationCallOrder[0]);
    });

    it('stops at the first failing boot step and never reaches the boot destroy', async () => {
        const { bootstrapper, calls } = makeBootstrapper();
        calls.queue.mockRejectedValue(new Error('queue failed'));

        await expect(bootstrapper.run()).rejects.toThrow('queue failed');

        expect(calls.invalidator).not.toHaveBeenCalled();
        expect(calls.destroy).not.toHaveBeenCalled();
    });
});
