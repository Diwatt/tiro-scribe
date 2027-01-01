/**
 * BootTuning tests: the learned profile lands in the throttle, then the boot
 * line journals the hardware the session runs on. An unreadable profile leaves
 * the neutral start in place and still journals the boot.
 */

import type { AppLogger } from '@/Core/AppLogger';
import { AdaptiveDutyCycleCalibration } from '@/Entity/AdaptiveDutyCycleCalibration';
import { BootTuning } from '@/Pipeline/Orchestration/BootTuning';
import { StepJobThrottler } from '@/Pipeline/Throttle/StepJobThrottler';
import { BootTuningReporter } from '@/Pipeline/TuningLog/BootTuningReporter';
import { makeSilentAdaptiveDutyCycleCalibrationRepository } from '../Throttle/ThrottleTestHarness';

const makeLogger = (): AppLogger => ({ debug: jest.fn(), error: jest.fn(), info: jest.fn(), warn: jest.fn(), getChannel: jest.fn(() => ({ logEvent: jest.fn(), getFile: jest.fn() })) } as unknown as AppLogger);

const makeCalibration = (): AdaptiveDutyCycleCalibration =>
    new AdaptiveDutyCycleCalibration({
        modelId: 'iPad8,10',
        platform: 'iPadOS',
        chargingRatio: 0.2,
        chargingSessionsObserved: 3,
        batteryRatio: 0.1,
        batterySessionsObserved: 1,
        baselineLongRtf: 0.85,
    });

const makeTuning = (
    loadCalibration: () => Promise<AdaptiveDutyCycleCalibration | null>,
): { tuning: BootTuning; restoreCalibration: jest.Mock; logger: AppLogger } => {
    const restoreCalibration = jest.fn();
    const logger = makeLogger();
    const calibrationRepository = makeSilentAdaptiveDutyCycleCalibrationRepository();
    (calibrationRepository.loadCalibration as jest.Mock).mockImplementation(loadCalibration);

    return {
        tuning: new BootTuning(
            calibrationRepository,
            { restoreCalibration } as unknown as StepJobThrottler,
            new BootTuningReporter(logger, {
                read: jest.fn(async () => ({ memory: { totalBytes: 16_000_000_000, isLowRamDevice: false } })),
            } as never),
            logger,
        ),
        restoreCalibration,
        logger,
    };
};

describe('BootTuning', () => {
    it('restores the learned profile into the throttle and journals the boot with it', async () => {
        const calibration = makeCalibration();
        const { tuning, restoreCalibration, logger } = makeTuning(async () => calibration);

        await tuning.tune();

        expect(restoreCalibration).toHaveBeenCalledWith(calibration);
        expect(logger.info).toHaveBeenCalledWith(
            '[BootTuning] boot completed',
            expect.objectContaining({
                totalMemoryMb: 16000,
                isLowRamDevice: false,
                hasLoadedCalibration: true,
                threads: 'default',
            }),
        );
    });

    it('keeps the neutral start when the profile is unreadable and still journals the boot', async () => {
        const { tuning, restoreCalibration, logger } = makeTuning(async () => {
            throw new Error('unreadable calibration file');
        });

        await tuning.tune();

        expect(restoreCalibration).not.toHaveBeenCalled();
        expect(logger.warn).toHaveBeenCalledWith(
            '[BootTuning] adaptive profile load failed, starting neutral',
            expect.objectContaining({ message: 'unreadable calibration file' }),
        );
        expect(logger.info).toHaveBeenCalledWith(
            '[BootTuning] boot completed',
            expect.objectContaining({ hasLoadedCalibration: false }),
        );
    });
});
