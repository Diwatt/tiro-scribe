/**
 * PipelineBootstrapper tests: the boot steps run in one order — the crashed
 * recordings recover first, then the queue backfill, then the step
 * invalidation, and the abandoned audio destroyed last (an invalidated
 * encounter may still need its audio).
 */

import { PipelineBootstrapper } from '@/Pipeline/Orchestration/PipelineBootstrapper';
import { BootTuning } from '@/Pipeline/Orchestration/BootTuning';
import { BootTuningReporter } from '@/Pipeline/TuningLog/BootTuningReporter';
import { StepJobThrottler } from '@/Pipeline/Throttle/StepJobThrottler';
import { makeSilentAdaptiveDutyCycleCalibrationRepository } from '../Throttle/ThrottleTestHarness';
import type { AppLogger } from '@/Core/AppLogger';

const makeLogger = (): AppLogger => ({ debug: jest.fn(), error: jest.fn(), info: jest.fn(), warn: jest.fn(), getChannel: jest.fn(() => ({ logEvent: jest.fn(), getFile: jest.fn() })) } as unknown as AppLogger);

const makeBootstrapper = (): {
    bootstrapper: PipelineBootstrapper;
    calls: Record<string, jest.Mock>;
    logger: AppLogger;
} => {
    const calls = {
        recovery: jest.fn(),
        queue: jest.fn(),
        invalidator: jest.fn(),
        destroy: jest.fn(),
    };
    const restoreCalibration = jest.fn();
    const logger = makeLogger();

    return {
        bootstrapper: new PipelineBootstrapper(
            { recoverInterruptedRecordings: calls.recovery } as never,
            { ensureQueueForEveryEncounter: calls.queue } as never,
            { invalidateOutdatedSteps: calls.invalidator } as never,
            { destroy: calls.destroy } as never,
            new BootTuning(
                makeSilentAdaptiveDutyCycleCalibrationRepository(),
                { restoreCalibration } as unknown as StepJobThrottler,
                new BootTuningReporter(logger, {
                    read: jest.fn(async () => ({ memory: { totalBytes: 16_000_000_000, isLowRamDevice: false } })),
                } as never),
                logger,
            ),
        ),
        calls,
        logger,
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

    it('logs the boot summary at INFO with the hardware reading', async () => {
        const { bootstrapper, logger } = makeBootstrapper();

        await bootstrapper.run();

        expect(logger.info).toHaveBeenCalledWith(
            '[BootTuning] boot completed',
            expect.objectContaining({
                totalMemoryMb: 16000,
                isLowRamDevice: false,
                hasLoadedCalibration: false,
                threads: 'default',
            }),
        );
        expect(logger.debug).not.toHaveBeenCalledWith('[BootTuning] boot completed', expect.anything());
    });

    it('stops at the first failing boot step and never reaches the boot destroy', async () => {
        const { bootstrapper, calls } = makeBootstrapper();
        calls.queue.mockRejectedValue(new Error('queue failed'));

        await expect(bootstrapper.run()).rejects.toThrow('queue failed');

        expect(calls.invalidator).not.toHaveBeenCalled();
        expect(calls.destroy).not.toHaveBeenCalled();
    });
});
