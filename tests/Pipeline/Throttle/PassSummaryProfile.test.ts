import type { AppLogger } from '@/Core/AppLogger';
import { ExecutionMode } from '@/Entity/Value/ExecutionMode';
import { StepKey } from '@/Entity/Value/StepKey';
import { PassSummaryTuningEvent } from '@/Pipeline/TuningLog/Value/PassSummaryTuningEvent';
import { AsrPassSummaryBuilder } from '@/Pipeline';
import { DeviceState } from '@/Pipeline/DeviceState/Value/DeviceState';
import { PowerReading } from '@/Pipeline/DeviceState/Value/PowerReading';
import { ThermalReading } from '@/Pipeline/DeviceState/Value/ThermalReading';
import { ThermalStatus } from '@/Pipeline/DeviceState/Value/ThermalStatus';
import { ModelCache } from '@/Pipeline/ModelLoading/ModelCache';
import { FinishedStepJob } from '@/Pipeline/Orchestration/Value/FinishedStepJob';
import { Policy } from '@/Pipeline/Throttle/Pace/Policy';
import { StrainSlowdown } from '@/Pipeline/Throttle/Pace/StrainSlowdown';
import { Preference } from '@/Pipeline/Throttle/Pace/Value/Preference';
import { Reserver } from '@/Pipeline/Throttle/Resource/Reserver';
import { StepDemand } from '@/Pipeline/Throttle/Value/StepDemand';
import { SegmentPlace } from '@/Pipeline/Step/Value/SegmentPlace';
import { StepJobTiming } from '@/Pipeline/Step/Value/StepJobTiming';
import type { CooldownCalibration } from '@/Entity/CooldownCalibration';
import type { CooldownCalibrationRepository } from '@/Repository/CooldownCalibrationRepository';
import { FakeDeviceStateReader, ManualClock, makeStepJobThrottlerParts, roomyMemory } from './ThrottleTestHarness';

const makeLogger = (): AppLogger =>
    ({ debug: jest.fn(), error: jest.fn(), info: jest.fn(), warn: jest.fn(), getChannel: jest.fn(() => ({ logEvent: jest.fn(), getFile: jest.fn() })) }) as unknown as AppLogger;

const chargingState = (): DeviceState =>
    new DeviceState(
        new ThermalReading(ThermalStatus.Nominal, null, false),
        new PowerReading(true, false, 1.0),
        false,
        roomyMemory(),
    );

const makeCapturingRepository = (): {
    repository: CooldownCalibrationRepository;
    saveCalibration: jest.Mock;
} => {
    const saveCalibration = jest.fn(async (calibration: CooldownCalibration): Promise<CooldownCalibration> => calibration);
    const repository = {
        getModelId: jest.fn((): string => 'iPad8,10'),
        getPlatform: jest.fn((): string => 'iPadOS'),
        loadCalibration: jest.fn(async (): Promise<CooldownCalibration | null> => null),
        saveCalibration,
        deleteCalibration: jest.fn(async (): Promise<void> => undefined),
    } as unknown as CooldownCalibrationRepository;

    return { repository, saveCalibration };
};

describe('PassSummaryProfile', () => {
    it('persists the charging session and journals the pass_summary with the folded profile', async () => {
        const clock = new ManualClock();
        const { repository, saveCalibration } = makeCapturingRepository();
        const stepJobThrottler = makeStepJobThrottlerParts(
            new FakeDeviceStateReader(chargingState()),
            new Policy(new Preference(false), new StrainSlowdown()),
            clock,
            new Reserver(new ModelCache({ load: jest.fn(), unload: jest.fn() } as never), async () => false),
            makeLogger(),
            undefined,
            repository,
        ).stepJobThrottler;
        const passSummaryBuilder = new AsrPassSummaryBuilder();
        passSummaryBuilder.add(new StepJobTiming('enc-1', new SegmentPlace(0, 1, true, false), 20_000, 16_000, 0.8));
        passSummaryBuilder.markEncounterCompleted('enc-1');
        const requirements = new StepDemand({ capabilities: [], estimatedRamBytes: 0, canUseAccelerator: false });

        await stepJobThrottler.askPermission(requirements, ExecutionMode.Background);
        await stepJobThrottler.reportFinished(new FinishedStepJob(StepKey.Asr, 16_000, true, null));
        const passReport = await stepJobThrottler.endPass();
        const passSummaries = passSummaryBuilder.buildCompletedPassSummaries(passReport);

        expect(saveCalibration).toHaveBeenCalledTimes(1);
        const saved = saveCalibration.mock.calls[0][0] as CooldownCalibration;
        expect(saved.getNbChargingPasses()).toBe(1);
        expect(saved.getNbBatteryPasses()).toBe(0);
        expect(passReport.calibration.getNbChargingPasses()).toBe(1);
        expect(stepJobThrottler.getCalibration().getNbChargingPasses()).toBe(1);
        expect(passSummaries).toHaveLength(1);
        const passSummary = passSummaries[0] as PassSummaryTuningEvent;
        expect(passSummary.updatedCalibration.getNbChargingPasses()).toBe(1);
        expect(passSummary.updatedCalibration.getNbBatteryPasses()).toBe(0);
        expect(passSummary.nbSegments).toBe(1);
        expect(passSummary.overallRtf).toBe(0.8);
    });
});
