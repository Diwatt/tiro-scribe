import type { AppLogger } from '@/Core/AppLogger';
import { ExecutionMode } from '@/Entity/Value/ExecutionMode';
import { StepKey } from '@/Entity/Value/StepKey';
import { PassSummaryTuningEvent } from '@/Pipeline/TuningLog/Value/PassSummaryTuningEvent';
import { AsrPassSummaryBuilder } from '@/Pipeline';
import { DeviceState } from '@/Pipeline/DeviceState/Value/DeviceState';
import { ThermalStatus } from '@/Pipeline/DeviceState/Value/ThermalStatus';
import { ModelCache } from '@/Pipeline/ModelLoading/ModelCache';
import { FinishedStepJob } from '@/Pipeline/Orchestration/Value/FinishedStepJob';
import { Policy } from '@/Pipeline/Throttle/Pace/Policy';
import { StrainSlowdown } from '@/Pipeline/Throttle/Pace/StrainSlowdown';
import { Settings } from '@/Pipeline/Throttle/Pace/Value/Settings';
import { Reserver } from '@/Pipeline/Throttle/Resource/Reserver';
import { StepRequirements } from '@/Pipeline/Throttle/Value/StepRequirements';
import { StepJobTiming } from '@/Pipeline/Step/Value/StepJobTiming';
import type { AdaptiveDutyCycleCalibration } from '@/Entity/AdaptiveDutyCycleCalibration';
import type { AdaptiveDutyCycleCalibrationRepository } from '@/Repository/AdaptiveDutyCycleCalibrationRepository';
import { FakeDeviceStateReader, ManualClock, makeStepJobThrottlerParts, roomyMemory } from './ThrottleTestHarness';

const makeLogger = (): AppLogger =>
    ({ debug: jest.fn(), error: jest.fn(), info: jest.fn(), warn: jest.fn(), getChannel: jest.fn(() => ({ logEvent: jest.fn(), getFile: jest.fn() })) }) as unknown as AppLogger;

const chargingState = (): DeviceState =>
    new DeviceState(ThermalStatus.Nominal, null, false, false, true, false, 1.0, roomyMemory());

const makeCapturingRepository = (): {
    repository: AdaptiveDutyCycleCalibrationRepository;
    saveCalibration: jest.Mock;
} => {
    const saveCalibration = jest.fn(async (calibration: AdaptiveDutyCycleCalibration): Promise<AdaptiveDutyCycleCalibration> => calibration);
    const repository = {
        getModelId: jest.fn((): string => 'iPad8,10'),
        getPlatform: jest.fn((): string => 'iPadOS'),
        loadCalibration: jest.fn(async (): Promise<AdaptiveDutyCycleCalibration | null> => null),
        saveCalibration,
        deleteCalibration: jest.fn(async (): Promise<void> => undefined),
    } as unknown as AdaptiveDutyCycleCalibrationRepository;

    return { repository, saveCalibration };
};

describe('PassSummaryProfile', () => {
    it('persists the charging session and journals the pass_summary with the folded profile', async () => {
        const clock = new ManualClock();
        const { repository, saveCalibration } = makeCapturingRepository();
        const stepJobThrottler = makeStepJobThrottlerParts(
            new FakeDeviceStateReader(chargingState()),
            new Policy(new Settings(false), new StrainSlowdown()),
            clock,
            new Reserver(new ModelCache({ load: jest.fn(), unload: jest.fn() } as never), async () => false),
            makeLogger(),
            undefined,
            repository,
        ).stepJobThrottler;
        const passSummaryBuilder = new AsrPassSummaryBuilder();
        passSummaryBuilder.add(new StepJobTiming('enc-1', 0, 1, true, false, 20_000, 16_000, 0.8));
        passSummaryBuilder.markEncounterCompleted('enc-1');
        const requirements = new StepRequirements({ capabilities: [], estimatedRamBytes: 0, canUseAccelerator: false });

        await stepJobThrottler.askPermission(requirements, ExecutionMode.Background);
        await stepJobThrottler.reportFinished(new FinishedStepJob(StepKey.Asr, 16_000, true, null));
        const passReport = await stepJobThrottler.endPass();
        const passSummaries = passSummaryBuilder.buildCompletedPassSummaries(passReport);

        expect(saveCalibration).toHaveBeenCalledTimes(1);
        const saved = saveCalibration.mock.calls[0][0] as AdaptiveDutyCycleCalibration;
        expect(saved.getChargingSessionsObserved()).toBe(1);
        expect(saved.getBatterySessionsObserved()).toBe(0);
        expect(passReport.calibration.getChargingSessionsObserved()).toBe(1);
        expect(stepJobThrottler.getCalibrationSnapshot().getChargingSessionsObserved()).toBe(1);
        expect(passSummaries).toHaveLength(1);
        const passSummary = passSummaries[0] as PassSummaryTuningEvent;
        expect(passSummary.updatedCalibration.getChargingSessionsObserved()).toBe(1);
        expect(passSummary.updatedCalibration.getBatterySessionsObserved()).toBe(0);
        expect(passSummary.nbSegments).toBe(1);
        expect(passSummary.overallRtf).toBe(0.8);
    });
});
