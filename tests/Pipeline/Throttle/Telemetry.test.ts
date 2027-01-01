import type { AppLogger } from '@/Core/AppLogger';
import { StepKey } from '@/Entity/Value/StepKey';
import { DeviceMemory } from '@/Pipeline/DeviceState/Value/DeviceMemory';
import { PowerReading } from '@/Pipeline/DeviceState/Value/PowerReading';
import { ThermalReading } from '@/Pipeline/DeviceState/Value/ThermalReading';
import { DeviceState } from '@/Pipeline/DeviceState/Value/DeviceState';
import { ThermalStatus } from '@/Pipeline/DeviceState/Value/ThermalStatus';
import { ReservedModelCollection } from '@/Pipeline/ModelLoading/Value/ReservedModelCollection';
import { FinishedStepJob } from '@/Pipeline/Orchestration/Value/FinishedStepJob';
import { SegmentPlace } from '@/Pipeline/Step/Value/SegmentPlace';
import { StepJobTiming } from '@/Pipeline/Step/Value/StepJobTiming';
import { Adjustment } from '@/Pipeline/Throttle/Cooldown/Value/Adjustment';
import { Cooldown } from '@/Pipeline/Throttle/Cooldown/Value/Cooldown';
import { LearnedCalibration } from '@/Pipeline/Throttle/Cooldown/Value/LearnedCalibration';
import { RatioChange } from '@/Pipeline/Throttle/Cooldown/Value/RatioChange';
import { RatioChangeReason } from '@/Pipeline/Throttle/Cooldown/Value/RatioChangeReason';
import { PassAccumulator } from '@/Pipeline/Throttle/Cooldown/PassAccumulator';
import { GrantedPace } from '@/Pipeline/Throttle/Pace/Value/GrantedPace';
import { GrantedThermalPace } from '@/Pipeline/Throttle/Pace/Value/GrantedThermalPace';
import { Pace } from '@/Pipeline/Throttle/Pace/Value/Pace';
import { WaitingPace } from '@/Pipeline/Throttle/Pace/Value/WaitingPace';
import { CoolingRecheck } from '@/Pipeline/Throttle/Postponement/Value/CoolingRecheck';
import { Postponement } from '@/Pipeline/Throttle/Postponement/Value/Postponement';
import { ResumeCondition } from '@/Pipeline/Throttle/Postponement/Value/ResumeCondition';
import { WaitReason } from '@/Pipeline/Throttle/Postponement/Value/WaitReason';
import { WaitTrigger } from '@/Pipeline/Throttle/Postponement/Value/WaitTrigger';
import { Telemetry } from '@/Pipeline/Throttle/Telemetry';
import { ComputeTarget, ExecutionBackend } from '@/Pipeline/Throttle/Value/ComputeTarget';
import { Grant } from '@/Pipeline/Throttle/Value/Grant';

const makeLogger = (): AppLogger =>
    ({
        debug: jest.fn(),
        error: jest.fn(),
        info: jest.fn(),
        warn: jest.fn(),
        getChannel: jest.fn(() => ({ logEvent: jest.fn(), getFile: jest.fn() })),
    }) as unknown as AppLogger;

const nominalState = (): DeviceState =>
    new DeviceState(
        new ThermalReading(ThermalStatus.Nominal, null, false),
        new PowerReading(false, false, 1.0),
        false,
        null,
    );

const timingOf = (): StepJobTiming =>
    new StepJobTiming('encounter-uuid', new SegmentPlace(0, 1, false, false), 20_000, 10_000, 0.5);

const finishedJobOf = (timing: StepJobTiming | null = null): FinishedStepJob =>
    new FinishedStepJob(StepKey.Asr, 1000, true, timing);

const grantOf = (): Grant =>
    new Grant(new ComputeTarget(ExecutionBackend.Cpu, ComputeTarget.DEFAULT_THREADS), ReservedModelCollection.create(new Map()));

describe('Telemetry', () => {
    it('logs the asked job with the device context, the decision, the reason and the pace', () => {
        const logger = makeLogger();
        const telemetry = new Telemetry(logger);

        telemetry.logPermission(grantOf(), nominalState(), new GrantedPace(Pace.Normal), 1500);

        expect(logger.debug).toHaveBeenCalledWith(
            '[StepJobThrottler] step job asked',
            expect.objectContaining({
                availableRamMb: null,
                thermalStatus: ThermalStatus.Nominal,
                decision: 'granted',
                reason: null,
                pace: Pace.Normal,
                remainingCooldownMs: 1500,
            }),
        );
    });

    it('logs a null pace when the decision is not granted', () => {
        const logger = makeLogger();
        const telemetry = new Telemetry(logger);

        telemetry.logPermission(
            new Postponement(WaitReason.CooldownPause, null, 500, Promise.resolve(WaitTrigger.Delay)),
            nominalState(),
            new WaitingPace(WaitReason.CooldownPause, ResumeCondition.DeviceCooled),
            500,
        );

        expect(logger.debug).toHaveBeenCalledWith(
            '[StepJobThrottler] step job asked',
            expect.objectContaining({
                decision: 'waiting',
                reason: WaitReason.CooldownPause,
                pace: null,
            }),
        );
    });

    it('logs the memory insufficient wait with the memory fields', () => {
        const logger = makeLogger();
        const telemetry = new Telemetry(logger);
        const state = new DeviceState(
            new ThermalReading(ThermalStatus.Nominal, null, false),
            new PowerReading(false, false, 1.0),
            false,
            new DeviceMemory(3_000_000_000, 16_000_000_000, false, true),
        );

        telemetry.logMemoryWait(state);

        expect(logger.debug).toHaveBeenCalledWith('[StepJobThrottler] memory insufficient wait', {
            availableRamMb: 3000,
            isUnderMemoryPressure: true,
            isLowRamDevice: false,
        });
    });

    it('logs the cooling recheck with the trigger slept and the next delay', () => {
        const logger = makeLogger();
        const telemetry = new Telemetry(logger);
        const previous = CoolingRecheck.initial().withArmed().withTrigger(WaitTrigger.Event);
        const next = previous.withOutcome(new GrantedPace(Pace.Normal));

        telemetry.logCoolingRecheck(previous, next, new GrantedPace(Pace.Normal));

        expect(logger.debug).toHaveBeenCalledWith('[StepJobThrottler] cooling probe', {
            wokenBy: WaitTrigger.Event,
            sleptDelayMs: CoolingRecheck.INITIAL_DELAY_MS,
            isStillStrained: false,
            nextDelayMs: 8000,
        });
    });

    it('logs a thermal pace change at INFO and in the tuning journal', () => {
        const logger = makeLogger();
        const telemetry = new Telemetry(logger);
        const previous = new GrantedThermalPace(ThermalStatus.Nominal, Pace.Normal);
        const current = new GrantedThermalPace(ThermalStatus.Light, Pace.Gentle);

        telemetry.logThermalPaceChange(previous, current, nominalState());

        expect(logger.getChannel).toHaveBeenCalledWith('tuning');
        expect(logger.info).toHaveBeenCalledWith('[StepJobThrottler] thermal pace changed', {
            fromThermal: ThermalStatus.Nominal,
            toThermal: ThermalStatus.Light,
            fromPace: Pace.Normal,
            toPace: Pace.Gentle,
            isCharging: false,
            availableRamMb: null,
            isThermalHeadroomMeasured: false,
        });
    });

    it('logs the ASR segment and throttle adjust events then the closed job', () => {
        const logger = makeLogger();
        const telemetry = new Telemetry(logger);
        const tuningChannel = { logEvent: jest.fn() };
        (logger.getChannel as jest.Mock).mockReturnValue(tuningChannel);
        const adjustment = new Adjustment(
            LearnedCalibration.neutral(),
            new RatioChange(0.1, 0.2, RatioChangeReason.ThermalRise),
        );

        telemetry.logFinished(
            finishedJobOf(timingOf()),
            Pace.Gentle,
            nominalState(),
            new Cooldown(0.5, 10000),
            adjustment,
            new PassAccumulator(),
        );

        expect(tuningChannel.logEvent).toHaveBeenCalledTimes(2);
        expect(logger.debug).toHaveBeenCalledWith('[StepJobThrottler] finished step job closed', {
            step: StepKey.Asr,
            pace: Pace.Gentle,
            durationMs: 1000,
            succeeded: true,
            pauseMs: 10000,
        });
    });

    it('logs no tuning event for a job without segment timing nor ratio change', () => {
        const logger = makeLogger();
        const telemetry = new Telemetry(logger);
        const tuningChannel = { logEvent: jest.fn() };
        (logger.getChannel as jest.Mock).mockReturnValue(tuningChannel);

        telemetry.logFinished(
            finishedJobOf(),
            Pace.Normal,
            nominalState(),
            new Cooldown(0, 0),
            new Adjustment(LearnedCalibration.neutral(), null),
            new PassAccumulator(),
        );

        expect(tuningChannel.logEvent).not.toHaveBeenCalled();
    });

    it('logs a post-job read failure, a stale unload and its failure and a calibration save failure', () => {
        const logger = makeLogger();
        const telemetry = new Telemetry(logger);

        telemetry.logPostJobReadFailure(new Error('sensor failed'));
        telemetry.logStaleCapabilityUnload(['asr']);
        telemetry.logStaleCapabilityUnloadFailure(['asr'], new Error('unload failed'));
        telemetry.logCalibrationSaveFailure(new Error('disk full'));

        expect(logger.warn).toHaveBeenCalledWith(
            '[StepJobThrottler] post-job device state unreadable, the pause falls back to the full one',
            { message: 'sensor failed' },
        );
        expect(logger.warn).toHaveBeenCalledWith(
            '[StepJobThrottler] stale native session: model capabilities unloaded for a fresh reload',
            { capabilities: ['asr'] },
        );
        expect(logger.warn).toHaveBeenCalledWith('[StepJobThrottler] stale capability unload failed', {
            capabilities: ['asr'],
            message: 'unload failed',
        });
        expect(logger.warn).toHaveBeenCalledWith('[StepJobThrottler] adaptive profile save failed', {
            message: 'disk full',
        });
    });
});
