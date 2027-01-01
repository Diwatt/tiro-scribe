/**
 * The throttle admission desk (docs/plan-compute-budget.md § 2 and § 5): the
 * cooldown debt surfaces as a waiting answer at the next request (its
 * remaining part only), a memory-pressured reading waits without loading the
 * model (a tight but quiet device loads), the accelerator is only taken when
 * possible AND available, threads stay 'default', and a reserved model is
 * never unloaded before the report. The state machine keeps one job in
 * flight at most and a wait, a failure or an interrupted worker never leaves
 * a phantom job behind. One manual clock, one counting loader: no real model,
 * no real time.
 */

import type { AppLogger } from '@/Core/AppLogger';
import dayjs from 'dayjs';
import { AdaptiveDutyCycleCalibration } from '@/Entity/AdaptiveDutyCycleCalibration';
import type { AdaptiveDutyCycleCalibrationRepository } from '@/Repository/AdaptiveDutyCycleCalibrationRepository';
import { ModelUnavailableException, PipelineException } from '@/Exception';
import { ExecutionMode } from '@/Entity/Value/ExecutionMode';
import { StepKey } from '@/Entity/Value/StepKey';
import { StepJobThrottler } from '@/Pipeline/Throttle/StepJobThrottler';
import { FinishedStepJob } from '@/Pipeline/Orchestration/Value/FinishedStepJob';
import { Calculator } from '@/Pipeline/Throttle/Cooldown/Calculator';
import { LearnedCalibration } from '@/Pipeline/Throttle/Cooldown/Value/LearnedCalibration';
import { ModelCache, type ModelLoader } from '@/Pipeline/ModelLoading/ModelCache';
import { Reserver } from '@/Pipeline/Throttle/Resource/Reserver';
import { Scheduler } from '@/Pipeline/Throttle/Postponement/Scheduler';
import { WaitReason } from '@/Pipeline/Throttle/Postponement/Value/WaitReason';
import { RefusedReason } from '@/Pipeline/Throttle/Value/RefusedReason';
import { ExecutionBackend } from '@/Pipeline/Throttle/Value/ComputeTarget';
import { StepDemand } from '@/Pipeline/Throttle/Value/StepDemand';
import { Policy } from '@/Pipeline/Throttle/Pace/Policy';
import { Preference } from '@/Pipeline/Throttle/Pace/Value/Preference';
import { StrainSlowdown } from '@/Pipeline/Throttle/Pace/StrainSlowdown';
import { ThermalStatus } from '@/Pipeline/DeviceState/Value/ThermalStatus';
import { DeviceState } from '@/Pipeline/DeviceState/Value/DeviceState';
import { PowerReading } from '@/Pipeline/DeviceState/Value/PowerReading';
import { ThermalReading } from '@/Pipeline/DeviceState/Value/ThermalReading';
import { ResumeCondition } from '@/Pipeline/Throttle/Postponement/Value/ResumeCondition';
import { WaitTrigger } from '@/Pipeline/Throttle/Postponement/Value/WaitTrigger';
import { Pace } from '@/Pipeline/Throttle/Pace/Value/Pace';
import { PipelineActivity } from '@/Pipeline/Orchestration/PipelineActivity';
import { PermissionAssertion } from './PermissionAssertion';
import {
    ManualClock,
    FakeDeviceStateReader,
    memoryOf,
    nominalState,
    pressuredMemory,
    roomyMemory,
    warmState,
    makeSilentAdaptiveDutyCycleCalibrationRepository,
    makeStepJobThrottler,
} from './ThrottleTestHarness';

const makeLogger = (): AppLogger => ({ debug: jest.fn(), error: jest.fn(), info: jest.fn(), warn: jest.fn(), getChannel: jest.fn(() => ({ logEvent: jest.fn(), getFile: jest.fn() })) } as unknown as AppLogger);

const pendingDurations = (clock: ManualClock): readonly number[] =>
    clock.getPendingSleeps().map((sleep) => sleep.durationMs);

const noModelRequirements = (): StepDemand => new StepDemand({ capabilities: [], estimatedRamBytes: 0, canUseAccelerator: false });
const asrRequirements = (): StepDemand => new StepDemand({ capabilities: ['asr-model'], estimatedRamBytes: 2_000_000_000, canUseAccelerator: false });
const heavyRequirements = (): StepDemand => new StepDemand({ capabilities: ['model-b'], estimatedRamBytes: 2_500_000_000, canUseAccelerator: false });
const modelARequirements = (): StepDemand =>
    new StepDemand({ capabilities: ['model-a'], estimatedRamBytes: 2_000_000_000, canUseAccelerator: false });

class CountingLoader implements ModelLoader {
    public readonly nbLoadsPerCapability = new Map<string, number>();
    public readonly nbUnloadsPerCapability = new Map<string, number>();

    public async load(capability: string): Promise<unknown> {
        this.nbLoadsPerCapability.set(capability, (this.nbLoadsPerCapability.get(capability) ?? 0) + 1);

        return { capability };
    }

    public async unload(capability: string): Promise<void> {
        this.nbUnloadsPerCapability.set(capability, (this.nbUnloadsPerCapability.get(capability) ?? 0) + 1);
    }
}

/** Fails the first load with a real error (not a wait), then loads. */
class FailingOnceLoader implements ModelLoader {
    public nbLoadCalls = 0;

    public async load(capability: string): Promise<unknown> {
        this.nbLoadCalls += 1;
        if (this.nbLoadCalls === 1) {
            throw new Error('the model store is unreadable');
        }

        return { capability };
    }

    public async unload(): Promise<void> {}
}

class UnavailableForAsrLoader implements ModelLoader {
    public async load(capability: string): Promise<unknown> {
        if (capability === 'asr-model') {
            throw new ModelUnavailableException('The model asr-model is not available: no wiring loads it');
        }

        return { capability };
    }

    public async unload(): Promise<void> {}
}

const preferencesOf = (isGentleDuringRecordingEnabled: boolean): Preference => new Preference(isGentleDuringRecordingEnabled);

const pacePolicyOf = (isGentleDuringRecordingEnabled: boolean): Policy =>
    new Policy(preferencesOf(isGentleDuringRecordingEnabled), new StrainSlowdown());

const gentleState = (): DeviceState => {
    // Moderate on battery: the row that still grants Gentle after the Light alignment.
    return new DeviceState(
        new ThermalReading(ThermalStatus.Moderate, null, false),
        new PowerReading(false, false, 1.0),
        false,
        roomyMemory(),
    );
};

const severeState = (): DeviceState => {
    return new DeviceState(
        new ThermalReading(ThermalStatus.Severe, null, false),
        new PowerReading(false, false, 1.0),
        false,
        roomyMemory(),
    );
};

/** Nominal or light thermal, power saver on, optionally mid-recording. */
const powerSaverStateOf = (thermalStatus: ThermalStatus, isRecordingInProgress: boolean): DeviceState => {
    return new DeviceState(
        new ThermalReading(thermalStatus, null, false),
        new PowerReading(false, true, 1.0),
        isRecordingInProgress,
        roomyMemory(),
    );
};

/** On battery at the given level, never plugged. */
const batteryStateOf = (level: number, thermalStatus: ThermalStatus): DeviceState => {
    return new DeviceState(
        new ThermalReading(thermalStatus, null, false),
        new PowerReading(false, false, level),
        false,
        roomyMemory(),
    );
};

/** A throttle over the given clock and signals, with the Gentle recording
 * setting enabled and an observing activity by default. */
const stepJobThrottlerWith = (
    clock: ManualClock,
    signals: FakeDeviceStateReader,
    loader: ModelLoader = new CountingLoader(),
    activity: PipelineActivity = new PipelineActivity(),
): StepJobThrottler =>
    makeStepJobThrottler(
        signals,
        pacePolicyOf(true),
        clock,
        new Reserver(new ModelCache(loader), async () => false),
        makeLogger(),
        activity,
    );

describe('StepJobThrottler', () => {
    describe('the cooldown debt', () => {
        it('a Gentle 20 s job waits 10 s before the next request (the required manual-clock test)', async () => {
            const clock = new ManualClock();
            const signals = new FakeDeviceStateReader(gentleState());
            const stepJobThrottler = makeStepJobThrottler(
                signals,
                pacePolicyOf(true),
                clock,
                new Reserver(new ModelCache(new CountingLoader()), async () => false),
                makeLogger(),
            );

            const granted = await stepJobThrottler.askPermission(noModelRequirements(), ExecutionMode.Background);
            PermissionAssertion.assertGranted(granted);
            await stepJobThrottler.reportFinished(new FinishedStepJob(StepKey.Vad, 20000, true));

            const answer = await stepJobThrottler.askPermission(noModelRequirements(), ExecutionMode.Background);

            PermissionAssertion.assertWaiting(answer);
            expect(PermissionAssertion.assertWaiting(answer).reason).toBe(WaitReason.CooldownPause);
            expect(pendingDurations(clock)).toEqual([10000]);
        });

        it('the pause is capped at 15 s', async () => {
            const clock = new ManualClock();
            const signals = new FakeDeviceStateReader(gentleState());
            const stepJobThrottler = makeStepJobThrottler(
                signals,
                pacePolicyOf(true),
                clock,
                new Reserver(new ModelCache(new CountingLoader()), async () => false),
                makeLogger(),
            );

            await stepJobThrottler.askPermission(noModelRequirements(), ExecutionMode.Background);
            await stepJobThrottler.reportFinished(new FinishedStepJob(StepKey.Vad, 60000, true));

            const answer = await stepJobThrottler.askPermission(noModelRequirements(), ExecutionMode.Background);

            PermissionAssertion.assertWaiting(answer);
            expect(pendingDurations(clock)).toEqual([Calculator.MAX_DURATION_MS]);
        });

        it('a job granted while warm waits 10 % of its duration before the next request', async () => {
            const clock = new ManualClock();
            const signals = new FakeDeviceStateReader(warmState());
            const stepJobThrottler = makeStepJobThrottler(
                signals,
                pacePolicyOf(true),
                clock,
                new Reserver(new ModelCache(new CountingLoader()), async () => false),
                makeLogger(),
            );

            await stepJobThrottler.askPermission(noModelRequirements(), ExecutionMode.Background);
            await stepJobThrottler.reportFinished(new FinishedStepJob(StepKey.Vad, 10000, true));

            const answer = await stepJobThrottler.askPermission(noModelRequirements(), ExecutionMode.Background);

            PermissionAssertion.assertWaiting(answer);
            expect(pendingDurations(clock)).toEqual([1000]);
        });

        it('a cold Normal job owes no cooldown pause', async () => {
            const clock = new ManualClock();
            const signals = new FakeDeviceStateReader(nominalState());
            const stepJobThrottler = makeStepJobThrottler(
                signals,
                pacePolicyOf(true),
                clock,
                new Reserver(new ModelCache(new CountingLoader()), async () => false),
                makeLogger(),
            );

            await stepJobThrottler.askPermission(noModelRequirements(), ExecutionMode.Background);
            await stepJobThrottler.reportFinished(new FinishedStepJob(StepKey.Vad, 10000, true));

            const answer = await stepJobThrottler.askPermission(noModelRequirements(), ExecutionMode.Background);

            PermissionAssertion.assertGranted(answer);
            expect(pendingDurations(clock)).toEqual([]);
        });

        it('the now throttle never waits for a pause', async () => {
            const clock = new ManualClock();
            const signals = new FakeDeviceStateReader(nominalState());
            const stepJobThrottler = makeStepJobThrottler(
                signals,
                pacePolicyOf(true),
                new ManualClock(),
                new Reserver(new ModelCache(new CountingLoader()), async () => false),
                makeLogger(),
            );

            const granted = await stepJobThrottler.askPermission(noModelRequirements(), ExecutionMode.Now);
            await stepJobThrottler.reportFinished(new FinishedStepJob(StepKey.Vad, 20000, true));

            const next = await stepJobThrottler.askPermission(noModelRequirements(), ExecutionMode.Now);

            PermissionAssertion.assertGranted(granted);
            PermissionAssertion.assertGranted(next);
            expect(pendingDurations(clock)).toEqual([]);
        });
    });


    describe('the cooling recheck', () => {
        it('converges the probe to the cap on a still-strained device and shrinks it once cooled', async () => {
            const clock = new ManualClock();
            const signals = new FakeDeviceStateReader(
                new DeviceState(
                    new ThermalReading(ThermalStatus.Severe, null, false),
                    new PowerReading(false, false, 1.0),
                    false,
                    roomyMemory(),
                ),
            );
            const stepJobThrottler = makeStepJobThrottler(
                signals,
                pacePolicyOf(true),
                clock,
                new Reserver(new ModelCache(new CountingLoader()), async () => false),
                makeLogger(),
            );

            const firstWait = await stepJobThrottler.askPermission(noModelRequirements(), ExecutionMode.Now);
            PermissionAssertion.assertWaiting(firstWait);
            expect(pendingDurations(clock)).toEqual([8000]);
            clock.advance(8000);

            await stepJobThrottler.askPermission(noModelRequirements(), ExecutionMode.Now);
            expect(pendingDurations(clock)).toEqual([12000]);
            clock.advance(12000);

            // still strained: 18 s, then the 20 s cap
            await stepJobThrottler.askPermission(noModelRequirements(), ExecutionMode.Now);
            expect(pendingDurations(clock)).toEqual([18000]);
            clock.advance(18000);
            await stepJobThrottler.askPermission(noModelRequirements(), ExecutionMode.Now);
            expect(pendingDurations(clock)).toEqual([20000]);
            clock.advance(20000);
            await stepJobThrottler.askPermission(noModelRequirements(), ExecutionMode.Now);
            expect(pendingDurations(clock)).toEqual([20000]);
            clock.advance(20000);

            // the device cooled: the grant lands, the shrink applies once
            signals.setState(nominalState());
            const granted = await stepJobThrottler.askPermission(noModelRequirements(), ExecutionMode.Now);
            PermissionAssertion.assertGranted(granted);
            await stepJobThrottler.reportFinished(new FinishedStepJob(StepKey.Vad, 1000, true));

            signals.setState(new DeviceState(
                new ThermalReading(ThermalStatus.Severe, null, false),
                new PowerReading(false, false, 1.0),
                false,
                roomyMemory(),
            ));
            await stepJobThrottler.askPermission(noModelRequirements(), ExecutionMode.Now);

            // round(20000 × 0.5): the cooled answer shrank the probe, and the
            // grant consumed the flag (no double shrink)
            expect(pendingDurations(clock)).toEqual([10000]);
        });

        it('counts a wait that is not thermal as a cooled one', async () => {
            const clock = new ManualClock();
            const signals = new FakeDeviceStateReader(
                new DeviceState(
                    new ThermalReading(ThermalStatus.Severe, null, false),
                    new PowerReading(false, false, 1.0),
                    false,
                    roomyMemory(),
                ),
            );
            const stepJobThrottler = makeStepJobThrottler(
                signals,
                pacePolicyOf(true),
                clock,
                new Reserver(new ModelCache(new CountingLoader()), async () => false),
                makeLogger(),
            );

            await stepJobThrottler.askPermission(noModelRequirements(), ExecutionMode.Now);
            expect(pendingDurations(clock)).toEqual([8000]);
            clock.advance(8000);

            // the thermal reason lifted but a battery hold waits instead: the
            // tension is gone, the shrink applies (8 s × 0.5 floors at 8 s)
            signals.setState(
                new DeviceState(
                    new ThermalReading(ThermalStatus.Nominal, null, false),
                    new PowerReading(false, false, 0.05),
                    false,
                    roomyMemory(),
                ),
            );
            const batteryWait = await stepJobThrottler.askPermission(noModelRequirements(), ExecutionMode.Now);
            PermissionAssertion.assertWaiting(batteryWait);
            expect(PermissionAssertion.assertWaiting(batteryWait).reason).toBe(WaitReason.BatteryLow);

            signals.setState(
                new DeviceState(
                    new ThermalReading(ThermalStatus.Severe, null, false),
                    new PowerReading(false, false, 0.05),
                    false,
                    roomyMemory(),
                ),
            );
            await stepJobThrottler.askPermission(noModelRequirements(), ExecutionMode.Now);
            expect(pendingDurations(clock)).toEqual([8000]);
        });

        it('the native thermal event wakes a 20 s probe early and the job leaves at once', async () => {
            const clock = new ManualClock();
            const signals = new FakeDeviceStateReader(severeState());
            const logger = makeLogger();
            const stepJobThrottler = makeStepJobThrottler(
                signals,
                pacePolicyOf(true),
                clock,
                new Reserver(new ModelCache(new CountingLoader()), async () => false),
                logger,
            );

            // climb the probe: 8 -> 12 -> 18 -> 20 s (cap) on a still-strained device
            await stepJobThrottler.askPermission(noModelRequirements(), ExecutionMode.Background);
            clock.advance(8000);
            await stepJobThrottler.askPermission(noModelRequirements(), ExecutionMode.Background);
            clock.advance(12000);
            await stepJobThrottler.askPermission(noModelRequirements(), ExecutionMode.Background);
            clock.advance(18000);
            const probeWait = await stepJobThrottler.askPermission(noModelRequirements(), ExecutionMode.Background);
            expect(pendingDurations(clock)).toEqual([20000]);

            // the native level event lands 12 s in: the wait resolves at once,
            // the listener unsubscribes, and the next request leaves with no
            // further sleep
            clock.advance(12000);
            signals.emitThermalDrop(ThermalStatus.Light);
            await PermissionAssertion.assertWaiting(probeWait).elapsed;
            expect(signals.getNbCoolingListeners()).toBe(0);

            const granted = await stepJobThrottler.askPermission(noModelRequirements(), ExecutionMode.Background);
            PermissionAssertion.assertGranted(granted);
            expect(logger.debug).toHaveBeenCalledWith(
                '[StepJobThrottler] cooling probe',
                expect.objectContaining({
                    wokenBy: WaitTrigger.Event,
                    sleptDelayMs: 20000,
                    isStillStrained: false,
                    nextDelayMs: 10000,
                }),
            );
        });

        it('a thermal event waking a cooling wait leaves the cooldown debt deadline to pay', async () => {
            const clock = new ManualClock();
            const signals = new FakeDeviceStateReader(gentleState());
            const stepJobThrottler = stepJobThrottlerWith(clock, signals);

            const granted = await stepJobThrottler.askPermission(noModelRequirements(), ExecutionMode.Background);
            PermissionAssertion.assertGranted(granted);
            await stepJobThrottler.reportFinished(new FinishedStepJob(StepKey.Vad, 20000, true));

            // the device turns severe: the cooling wait arms on the native event
            signals.setState(severeState());
            const cooling = await stepJobThrottler.askPermission(noModelRequirements(), ExecutionMode.Background);
            PermissionAssertion.assertWaiting(cooling);

            // the event lands 5 s in - the 10 s cooldown debt is still running
            clock.advance(5000);
            signals.emitThermalDrop(ThermalStatus.Nominal);
            await PermissionAssertion.assertWaiting(cooling).elapsed;

            // back to nominal the job is admissible, but the remaining 5 s
            // of the pause survive the early wake
            signals.setState(nominalState());
            const pause = await stepJobThrottler.askPermission(noModelRequirements(), ExecutionMode.Background);
            PermissionAssertion.assertWaiting(pause);
            expect(PermissionAssertion.assertWaiting(pause).reason).toBe(WaitReason.CooldownPause);

            // the deadline runs to its end - the orphaned 8 s probe timer of
            // the early wake is a no-op, like the charger wait's guard delay
            clock.advance(5000);
            const admissible = await stepJobThrottler.askPermission(noModelRequirements(), ExecutionMode.Background);
            PermissionAssertion.assertGranted(admissible);
        });

        it('a probe that wins the race unsubscribes the thermal listener', async () => {
            const clock = new ManualClock();
            const signals = new FakeDeviceStateReader(severeState());
            const stepJobThrottler = stepJobThrottlerWith(clock, signals);

            const cooling = await stepJobThrottler.askPermission(noModelRequirements(), ExecutionMode.Background);
            expect(signals.getNbCoolingListeners()).toBe(1);

            clock.advance(8000);
            await PermissionAssertion.assertWaiting(cooling).elapsed;
            expect(signals.getNbCoolingListeners()).toBe(0);

            // a late drop has nothing left to resolve
            signals.emitThermalDrop(ThermalStatus.Nominal);
            expect(signals.getNbCoolingListeners()).toBe(0);
        });

        it('a Nominal headroom wait probes on the delay alone, never subscribing', async () => {
            const clock = new ManualClock();
            const signals = new FakeDeviceStateReader(
                new DeviceState(
                    new ThermalReading(ThermalStatus.Nominal, 0.85, true),
                    new PowerReading(false, false, 1.0),
                    true,
                    roomyMemory(),
                ),
            );
            const stepJobThrottler = stepJobThrottlerWith(clock, signals);

            // a recording mid-flight with a strained measured headroom: on
            // Nominal no level event can ever come, so the wait stays
            // probe-only
            const waiting = await stepJobThrottler.askPermission(noModelRequirements(), ExecutionMode.Background);

            PermissionAssertion.assertWaiting(waiting);
            expect(PermissionAssertion.assertWaiting(waiting).reason).toBe(WaitReason.ThermalHeadroomLow);
            expect(pendingDurations(clock)).toEqual([8000]);
            expect(signals.getNbCoolingListeners()).toBe(0);
        });
    });

    describe('the now rules', () => {
        it('the now throttle waits on cooling past a Severe-or-worse state', async () => {
            const signals = new FakeDeviceStateReader(
                new DeviceState(
                    new ThermalReading(ThermalStatus.Severe, null, false),
                    new PowerReading(false, false, 1.0),
                    false,
                    roomyMemory(),
                ),
            );
            const stepJobThrottler = makeStepJobThrottler(
                signals,
                pacePolicyOf(true),
                new ManualClock(),
                new Reserver(new ModelCache(new CountingLoader()), async () => false),
                makeLogger(),
            );

            const answer = await stepJobThrottler.askPermission(noModelRequirements(), ExecutionMode.Now);

            PermissionAssertion.assertWaiting(answer);
            expect(PermissionAssertion.assertWaiting(answer).reason).toBe(WaitReason.ThermalSevereOrWorse);
        });

        it('the now throttle refuses while a recording is in progress', async () => {
            const signals = new FakeDeviceStateReader(
                new DeviceState(
                    new ThermalReading(ThermalStatus.Nominal, null, false),
                    new PowerReading(false, false, 1.0),
                    true,
                    roomyMemory(),
                ),
            );
            const stepJobThrottler = makeStepJobThrottler(
                signals,
                pacePolicyOf(true),
                new ManualClock(),
                new Reserver(new ModelCache(new CountingLoader()), async () => false),
                makeLogger(),
            );

            const answer = await stepJobThrottler.askPermission(noModelRequirements(), ExecutionMode.Now);

            PermissionAssertion.assertRefused(answer);
            expect(PermissionAssertion.assertRefused(answer).reason).toBe(RefusedReason.RecordingInProgress);
        });
    });

    describe('the model and memory checks', () => {
        it('a missing model loads once and stays loaded across requests', async () => {
            const loader = new CountingLoader();
            const signals = new FakeDeviceStateReader(nominalState());
            const stepJobThrottler = makeStepJobThrottler(
                signals,
                pacePolicyOf(true),
                new ManualClock(),
                new Reserver(new ModelCache(loader), async () => false),
                makeLogger(),
            );

            const granted = await stepJobThrottler.askPermission(asrRequirements(), ExecutionMode.Now);
            const models = PermissionAssertion.assertGranted(granted).models;
            await stepJobThrottler.reportFinished(new FinishedStepJob(StepKey.Asr, 1000, true));
            const regranted = await stepJobThrottler.askPermission(asrRequirements(), ExecutionMode.Now);

            PermissionAssertion.assertGranted(granted);
            expect(loader.nbLoadsPerCapability.get('asr-model')).toBe(1);
            expect(models.get<{ capability: string }>('asr-model').capability).toBe('asr-model');
            PermissionAssertion.assertGranted(regranted);
            expect(loader.nbLoadsPerCapability.get('asr-model')).toBe(1);
        });

        it('a memory-tight but pressure-free reading loads the model', async () => {
            const loader = new CountingLoader();
            const signals = new FakeDeviceStateReader(
                new DeviceState(
                    new ThermalReading(ThermalStatus.Nominal, null, false),
                    new PowerReading(false, false, 1.0),
                    false,
                    memoryOf(1_000_000_000),
                ),
            );
            const stepJobThrottler = makeStepJobThrottler(
                signals,
                pacePolicyOf(true),
                new ManualClock(),
                new Reserver(new ModelCache(loader), async () => false),
                makeLogger(),
            );

            const answer = await stepJobThrottler.askPermission(asrRequirements(), ExecutionMode.Now);

            PermissionAssertion.assertGranted(answer);
            expect(loader.nbLoadsPerCapability.get('asr-model')).toBe(1);
        });

        it('a device under memory pressure waits without loading the model', async () => {
            const loader = new CountingLoader();
            const logger = makeLogger();
            const signals = new FakeDeviceStateReader(
                new DeviceState(
                    new ThermalReading(ThermalStatus.Nominal, null, false),
                    new PowerReading(false, false, 1.0),
                    false,
                    pressuredMemory(),
                ),
            );
            const stepJobThrottler = makeStepJobThrottler(
                signals,
                pacePolicyOf(true),
                new ManualClock(),
                new Reserver(new ModelCache(loader), async () => false),
                logger,
            );

            const answer = await stepJobThrottler.askPermission(asrRequirements(), ExecutionMode.Now);

            PermissionAssertion.assertWaiting(answer);
            expect(PermissionAssertion.assertWaiting(answer).reason).toBe(WaitReason.MemoryInsufficient);
            expect(logger.debug).toHaveBeenCalledWith(
                '[StepJobThrottler] memory insufficient wait',
                expect.objectContaining({
                    availableRamMb: 3000,
                    isUnderMemoryPressure: true,
                    isLowRamDevice: false,
                }),
            );
            expect(loader.nbLoadsPerCapability.has('asr-model')).toBe(false);
        });

        it('a model the loader reports unavailable waits with the retry delay', async () => {
            const clock = new ManualClock();
            const signals = new FakeDeviceStateReader(nominalState());
            const stepJobThrottler = makeStepJobThrottler(
                signals,
                pacePolicyOf(true),
                clock,
                new Reserver(new ModelCache(new UnavailableForAsrLoader()), async () => false),
                makeLogger(),
            );

            const answer = await stepJobThrottler.askPermission(asrRequirements(), ExecutionMode.Now);

            PermissionAssertion.assertWaiting(answer);
            expect(PermissionAssertion.assertWaiting(answer).reason).toBe(WaitReason.ModelUnavailable);
            expect(pendingDurations(clock)).toEqual([Scheduler.RESOURCE_RETRY_DELAY_MS]);
        });

        it('an unknown memory reading never blocks a load', async () => {
            const loader = new CountingLoader();
            const signals = new FakeDeviceStateReader(
                new DeviceState(
                    new ThermalReading(ThermalStatus.Nominal, null, false),
                    new PowerReading(false, false, 1.0),
                    false,
                    null,
                ),
            );
            const stepJobThrottler = makeStepJobThrottler(
                signals,
                pacePolicyOf(true),
                new ManualClock(),
                new Reserver(new ModelCache(loader), async () => false),
                makeLogger(),
            );

            const answer = await stepJobThrottler.askPermission(asrRequirements(), ExecutionMode.Now);

            PermissionAssertion.assertGranted(answer);
            expect(loader.nbLoadsPerCapability.get('asr-model')).toBe(1);
        });

        it('a reserved model is never unloaded before the report, and may be after', async () => {
            const loader = new CountingLoader();
            const signals = new FakeDeviceStateReader(
                new DeviceState(
                    new ThermalReading(ThermalStatus.Nominal, null, false),
                    new PowerReading(false, false, 1.0),
                    false,
                    roomyMemory(),
                ),
            );
            const stepJobThrottler = makeStepJobThrottler(
                signals,
                pacePolicyOf(true),
                new ManualClock(),
                new Reserver(new ModelCache(loader), async () => false),
                makeLogger(),
            );

            const grantedA = await stepJobThrottler.askPermission(modelARequirements(), ExecutionMode.Now);
            PermissionAssertion.assertGranted(grantedA);

            // while model-a holds its reservation no other preparer runs:
            // nothing can unload it to make room, a second request fails fast
            await expect(stepJobThrottler.askPermission(heavyRequirements(), ExecutionMode.Now)).rejects.toThrow(PipelineException);
            expect(loader.nbUnloadsPerCapability.get('model-a')).toBeUndefined();

            // after the report the reserve ends: the pressured demand frees
            // model-a without loading model-b
            signals.setState(new DeviceState(
                new ThermalReading(ThermalStatus.Nominal, null, false),
                new PowerReading(false, false, 1.0),
                false,
                pressuredMemory(),
            ));
            await stepJobThrottler.reportFinished(new FinishedStepJob(StepKey.Vad, 1000, true));
            const answerBAgain = await stepJobThrottler.askPermission(heavyRequirements(), ExecutionMode.Now);
            PermissionAssertion.assertWaiting(answerBAgain);
            expect(PermissionAssertion.assertWaiting(answerBAgain).reason).toBe(WaitReason.MemoryInsufficient);
            expect(loader.nbUnloadsPerCapability.get('model-a')).toBe(1);
            expect(loader.nbLoadsPerCapability.get('model-a')).toBe(1);

            // the pressure lifts: model-a loads again (a fresh instance after the pressured eviction)
            signals.setState(new DeviceState(
                new ThermalReading(ThermalStatus.Nominal, null, false),
                new PowerReading(false, false, 1.0),
                false,
                roomyMemory(),
            ));
            const grantedAAgain = await stepJobThrottler.askPermission(modelARequirements(), ExecutionMode.Now);
            PermissionAssertion.assertGranted(grantedAAgain);
            expect(loader.nbLoadsPerCapability.get('model-a')).toBe(2);
        });
    });

    describe('the state machine', () => {
        it('charges no second cooldown when a cooling wait already covered the deadline (38 s of cooling over a 15 s pause)', async () => {
            const clock = new ManualClock();
            const signals = new FakeDeviceStateReader(gentleState());
            const stepJobThrottler = stepJobThrottlerWith(clock, signals);

            // a 30 s Gentle job owes the capped 15 s pause: the deadline sits 15 s ahead
            await stepJobThrottler.askPermission(noModelRequirements(), ExecutionMode.Background);
            clock.advance(30000);
            await stepJobThrottler.reportFinished(new FinishedStepJob(StepKey.Vad, 30000, true));

            // the phone heats up meanwhile: the cooling probes (8 + 12 + 18 s)
            // outlast the pause deadline
            signals.setState(severeState());
            for (const probeMs of [8000, 12000, 18000]) {
                const cooling = await stepJobThrottler.askPermission(noModelRequirements(), ExecutionMode.Background);
                PermissionAssertion.assertWaiting(cooling);
                expect(pendingDurations(clock)).toEqual([probeMs]);
                clock.advance(probeMs);
            }

            // cooled: the device already rested through the probes, no pause is left to pay
            signals.setState(gentleState());
            const answer = await stepJobThrottler.askPermission(noModelRequirements(), ExecutionMode.Background);

            PermissionAssertion.assertGranted(answer);
            expect(pendingDurations(clock)).toEqual([]);
        });

        it('an idle queue pays no pause: the deadline expired on its own', async () => {
            const clock = new ManualClock();
            const signals = new FakeDeviceStateReader(gentleState());
            const stepJobThrottler = stepJobThrottlerWith(clock, signals);

            await stepJobThrottler.askPermission(noModelRequirements(), ExecutionMode.Background);
            await stepJobThrottler.reportFinished(new FinishedStepJob(StepKey.Vad, 20000, true));

            // the next job only arrives 50 s later
            clock.advance(50000);
            const answer = await stepJobThrottler.askPermission(noModelRequirements(), ExecutionMode.Background);

            PermissionAssertion.assertGranted(answer);
            expect(pendingDurations(clock)).toEqual([]);
        });

        it('the pause follows the post-job device state: a job started cold and ending warm owes the tenth', async () => {
            const clock = new ManualClock();
            const signals = new FakeDeviceStateReader(nominalState());
            const stepJobThrottler = stepJobThrottlerWith(clock, signals);

            const granted = await stepJobThrottler.askPermission(noModelRequirements(), ExecutionMode.Background);
            PermissionAssertion.assertGranted(granted);

            // the job's own effort warmed the phone
            signals.setState(warmState());
            await stepJobThrottler.reportFinished(new FinishedStepJob(StepKey.Vad, 10000, true));

            const answer = await stepJobThrottler.askPermission(noModelRequirements(), ExecutionMode.Background);

            PermissionAssertion.assertWaiting(answer);
            expect(pendingDurations(clock)).toEqual([1000]);
        });

        it('the pause follows the post-job device state: a job started warm and ending cold owes nothing', async () => {
            const clock = new ManualClock();
            const signals = new FakeDeviceStateReader(warmState());
            const stepJobThrottler = stepJobThrottlerWith(clock, signals);

            await stepJobThrottler.askPermission(noModelRequirements(), ExecutionMode.Background);

            // the phone cooled down during the job
            signals.setState(nominalState());
            await stepJobThrottler.reportFinished(new FinishedStepJob(StepKey.Vad, 10000, true));

            const answer = await stepJobThrottler.askPermission(noModelRequirements(), ExecutionMode.Background);

            PermissionAssertion.assertGranted(answer);
            expect(pendingDurations(clock)).toEqual([]);
        });

        it('a Now demand never waits for the cooldown deadline', async () => {
            const clock = new ManualClock();
            const signals = new FakeDeviceStateReader(gentleState());
            const stepJobThrottler = stepJobThrottlerWith(clock, signals);

            await stepJobThrottler.askPermission(noModelRequirements(), ExecutionMode.Background);
            await stepJobThrottler.reportFinished(new FinishedStepJob(StepKey.Vad, 20000, true));

            const answer = await stepJobThrottler.askPermission(noModelRequirements(), ExecutionMode.Now);

            PermissionAssertion.assertGranted(answer);
            expect(pendingDurations(clock)).toEqual([]);
        });

        it('a preparer that waits leaves no phantom job and publishes no pace', async () => {
            const clock = new ManualClock();
            const activity = new PipelineActivity();
            const signals = new FakeDeviceStateReader(
                new DeviceState(
                    new ThermalReading(ThermalStatus.Nominal, null, false),
                    new PowerReading(false, false, 1.0),
                    false,
                    pressuredMemory(),
                ),
            );
            const stepJobThrottler = stepJobThrottlerWith(clock, signals, new CountingLoader(), activity);

            const waiting = await stepJobThrottler.askPermission(asrRequirements(), ExecutionMode.Now);

            PermissionAssertion.assertWaiting(waiting);
            expect(activity.getReading().pace).toBeNull();

            // the pressure lifts: the request is admitted again without any invariant complaint
            signals.setState(nominalState());
            const granted = await stepJobThrottler.askPermission(asrRequirements(), ExecutionMode.Now);

            PermissionAssertion.assertGranted(granted);
            expect(activity.getReading().pace).toBe(Pace.Full);
        });

        it('a preparer that fails leaves no phantom job either', async () => {
            const clock = new ManualClock();
            const loader = new FailingOnceLoader();
            const stepJobThrottler = stepJobThrottlerWith(clock, new FakeDeviceStateReader(nominalState()), loader);

            await expect(stepJobThrottler.askPermission(asrRequirements(), ExecutionMode.Now)).rejects.toThrow('the model store is unreadable');

            const granted = await stepJobThrottler.askPermission(asrRequirements(), ExecutionMode.Now);

            PermissionAssertion.assertGranted(granted);
        });

        it('endPass frees a reservation left by an interrupted worker and resets the state', async () => {
            const clock = new ManualClock();
            const loader = new CountingLoader();
            const stepJobThrottler = stepJobThrottlerWith(clock, new FakeDeviceStateReader(nominalState()), loader);

            await stepJobThrottler.askPermission(asrRequirements(), ExecutionMode.Now);
            // the worker dies before the report: nothing else may run
            await expect(stepJobThrottler.askPermission(noModelRequirements(), ExecutionMode.Now)).rejects.toThrow(PipelineException);

            await stepJobThrottler.endPass();

            // the reservation is gone: the model returned its RAM and the throttle is idle again
            expect(loader.nbUnloadsPerCapability.get('asr-model')).toBe(1);
            const granted = await stepJobThrottler.askPermission(asrRequirements(), ExecutionMode.Now);
            PermissionAssertion.assertGranted(granted);
            expect(loader.nbLoadsPerCapability.get('asr-model')).toBe(2);
        });

        it('a second request while a job runs fails fast, and so does a report without a job', async () => {
            const clock = new ManualClock();
            const stepJobThrottler = stepJobThrottlerWith(clock, new FakeDeviceStateReader(nominalState()));

            await expect(stepJobThrottler.reportFinished(new FinishedStepJob(StepKey.Vad, 1000, true))).rejects.toThrow(PipelineException);

            await stepJobThrottler.askPermission(noModelRequirements(), ExecutionMode.Now);
            await expect(stepJobThrottler.askPermission(noModelRequirements(), ExecutionMode.Now)).rejects.toThrow(PipelineException);
        });

        it('a cooling wait shorter than the pause deadline leaves the remaining pause to pay', async () => {
            const clock = new ManualClock();
            const signals = new FakeDeviceStateReader(gentleState());
            const stepJobThrottler = stepJobThrottlerWith(clock, signals);

            // a 30 s Gentle job owes the capped 15 s pause
            await stepJobThrottler.askPermission(noModelRequirements(), ExecutionMode.Background);
            await stepJobThrottler.reportFinished(new FinishedStepJob(StepKey.Vad, 30000, true));

            // the phone heats up: the cooling probe lasts 8 s only
            signals.setState(severeState());
            const cooling = await stepJobThrottler.askPermission(noModelRequirements(), ExecutionMode.Background);
            PermissionAssertion.assertWaiting(cooling);
            expect(pendingDurations(clock)).toEqual([8000]);
            clock.advance(8000);

            // the thermal gate lifts: the 7 s the probe did not cover are still owed
            signals.setState(gentleState());
            const pause = await stepJobThrottler.askPermission(noModelRequirements(), ExecutionMode.Background);
            expect(PermissionAssertion.assertWaiting(pause).reason).toBe(WaitReason.CooldownPause);
            expect(pendingDurations(clock)).toEqual([7000]);
        });

        it('the pass end keeps the pause deadline: a job arriving right after still pays it', async () => {
            const clock = new ManualClock();
            const signals = new FakeDeviceStateReader(gentleState());
            const stepJobThrottler = stepJobThrottlerWith(clock, signals);

            await stepJobThrottler.askPermission(noModelRequirements(), ExecutionMode.Background);
            await stepJobThrottler.reportFinished(new FinishedStepJob(StepKey.Vad, 20000, true));

            // the queue runs empty and the pass ends; a job arrives 2 s later
            await stepJobThrottler.endPass();
            clock.advance(2000);

            const answer = await stepJobThrottler.askPermission(noModelRequirements(), ExecutionMode.Background);
            expect(PermissionAssertion.assertWaiting(answer).reason).toBe(WaitReason.CooldownPause);
            expect(pendingDurations(clock)).toEqual([8000]);
        });

        it('an unreadable post-job device state falls back to the full pause and never leaves the job in flight', async () => {
            const clock = new ManualClock();
            const signals = new FakeDeviceStateReader(nominalState());
            const logger = makeLogger();
            jest.spyOn(signals, 'read').mockResolvedValueOnce(nominalState()).mockRejectedValueOnce(new Error('native sensor read failed'));
            const stepJobThrottler = makeStepJobThrottler(
                signals,
                pacePolicyOf(true),
                clock,
                new Reserver(new ModelCache(new CountingLoader()), async () => false),
                logger,
            );

            // a cold Normal job owes nothing; the unreadable post-job state owes the full tenth
            await stepJobThrottler.askPermission(noModelRequirements(), ExecutionMode.Background);
            await stepJobThrottler.reportFinished(new FinishedStepJob(StepKey.Vad, 10000, true));

            expect(logger.warn).toHaveBeenCalledTimes(1);

            const answer = await stepJobThrottler.askPermission(noModelRequirements(), ExecutionMode.Background);
            expect(PermissionAssertion.assertWaiting(answer).reason).toBe(WaitReason.CooldownPause);
            expect(pendingDurations(clock)).toEqual([1000]);
        });

        it('a 45 % battery on a warming phone resumes through the cooling probe, never waiting for a charger', async () => {
            const clock = new ManualClock();
            const signals = new FakeDeviceStateReader(batteryStateOf(0.45, ThermalStatus.Severe));
            const stepJobThrottler = stepJobThrottlerWith(clock, signals);

            // the thermal gate holds on the cooling probe, not on the charger
            const cooling = await stepJobThrottler.askPermission(noModelRequirements(), ExecutionMode.Background);
            expect(PermissionAssertion.assertWaiting(cooling).resumeWhen).toBe(ResumeCondition.DeviceCooled);
            expect(pendingDurations(clock)).toEqual([8000]);
            clock.advance(8000);

            // the phone cools to Light: the battery band caps the pace at Gentle, the job runs unplugged
            signals.setState(batteryStateOf(0.45, ThermalStatus.Light));
            const warm = await stepJobThrottler.askPermission(noModelRequirements(), ExecutionMode.Background);
            PermissionAssertion.assertGranted(warm);
            await stepJobThrottler.reportFinished(new FinishedStepJob(StepKey.Vad, 1000, true));
            clock.advance(1000);

            // back to Nominal, still unplugged: the band grants Gentle instead of holding
            signals.setState(batteryStateOf(0.45, ThermalStatus.Nominal));
            const nominal = await stepJobThrottler.askPermission(noModelRequirements(), ExecutionMode.Background);
            PermissionAssertion.assertGranted(nominal);
            expect(pendingDurations(clock)).toEqual([]);
        });
    });

    describe('the power saver waits on its own cause', () => {
        it('a cold recording under power saver never arms the 8 s cooling probe', async () => {
            const clock = new ManualClock();
            const signals = new FakeDeviceStateReader(powerSaverStateOf(ThermalStatus.Nominal, true));
            const stepJobThrottler = stepJobThrottlerWith(clock, signals);

            const waiting = await stepJobThrottler.askPermission(noModelRequirements(), ExecutionMode.Background);

            PermissionAssertion.assertWaiting(waiting);
            expect(PermissionAssertion.assertWaiting(waiting).reason).toBe(WaitReason.PowerSaverActive);
            expect(PermissionAssertion.assertWaiting(waiting).resumeWhen).toBe(ResumeCondition.PowerSaverDisabled);
            expect(pendingDurations(clock)).toEqual([30000]);

            // the power saver lingers: the wait stays a 30 s re-check, the probe never grows
            clock.advance(30000);
            await stepJobThrottler.askPermission(noModelRequirements(), ExecutionMode.Background);
            expect(pendingDurations(clock)).toEqual([30000]);

            // the learned cooling delay was never touched: a real cooling wait still starts at its floor
            clock.advance(30000);
            signals.setState(severeState());
            await stepJobThrottler.askPermission(noModelRequirements(), ExecutionMode.Background);
            expect(pendingDurations(clock)).toEqual([8000]);
        });

        it('a light idle phone under power saver runs gentle, downgraded from normal', async () => {
            const clock = new ManualClock();
            const signals = new FakeDeviceStateReader(powerSaverStateOf(ThermalStatus.Light, false));
            const stepJobThrottler = stepJobThrottlerWith(clock, signals);

            const granted = await stepJobThrottler.askPermission(noModelRequirements(), ExecutionMode.Background);

            PermissionAssertion.assertGranted(granted);
            expect(pendingDurations(clock)).toEqual([]);
        });
    });

    describe('the cadence logs', () => {
        const stepJobThrottlerWithLoggerOf = (
            clock: ManualClock,
            signals: FakeDeviceStateReader,
            logger: AppLogger,
        ): StepJobThrottler =>
            makeStepJobThrottler(
                signals,
                pacePolicyOf(true),
                clock,
                new Reserver(new ModelCache(new CountingLoader()), async () => false),
                logger,
            );

        it('publishes each asked job with the raw thermal reading and the pace', async () => {
            const clock = new ManualClock();
            const logger = makeLogger();
            const stepJobThrottler = stepJobThrottlerWithLoggerOf(clock, new FakeDeviceStateReader(nominalState()), logger);

            await stepJobThrottler.askPermission(noModelRequirements(), ExecutionMode.Background);

            expect(logger.debug).toHaveBeenCalledWith(
                '[StepJobThrottler] step job asked',
                expect.objectContaining({
                    availableRamMb: 8000,
                    isUnderMemoryPressure: false,
                    thermalStatus: ThermalStatus.Nominal,
                    isThermalHeadroomMeasured: false,
                    isPowerSaverActive: false,
                    decision: 'granted',
                    pace: Pace.Normal,
                    remainingCooldownMs: 0,
                }),
            );
        });

        it('logs a thermal pace change at INFO only when the granted thermal or pace actually changes', async () => {
            const clock = new ManualClock();
            const logger = makeLogger();
            const signals = new FakeDeviceStateReader(nominalState());
            const stepJobThrottler = stepJobThrottlerWithLoggerOf(clock, signals, logger);

            await stepJobThrottler.askPermission(noModelRequirements(), ExecutionMode.Background);
            await stepJobThrottler.reportFinished(new FinishedStepJob(StepKey.Vad, 1000, true));
            await stepJobThrottler.askPermission(noModelRequirements(), ExecutionMode.Background);

            expect(logger.info).toHaveBeenCalledTimes(1);
            expect(logger.info).toHaveBeenCalledWith(
                '[StepJobThrottler] thermal pace changed',
                expect.objectContaining({
                    fromThermal: null,
                    toThermal: ThermalStatus.Nominal,
                    fromPace: null,
                    toPace: Pace.Normal,
                    availableRamMb: 8000,
                    isThermalHeadroomMeasured: false,
                }),
            );

            await stepJobThrottler.reportFinished(new FinishedStepJob(StepKey.Vad, 1000, true));
            signals.setState(batteryStateOf(1.0, ThermalStatus.Moderate));
            await stepJobThrottler.askPermission(noModelRequirements(), ExecutionMode.Background);

            expect(logger.info).toHaveBeenCalledTimes(2);
            expect(logger.info).toHaveBeenLastCalledWith(
                '[StepJobThrottler] thermal pace changed',
                expect.objectContaining({
                    fromThermal: ThermalStatus.Nominal,
                    toThermal: ThermalStatus.Moderate,
                    fromPace: Pace.Normal,
                    toPace: Pace.Gentle,
                }),
            );
        });

        it('logs the pause of the finished job next to its pace', async () => {
            const clock = new ManualClock();
            const logger = makeLogger();
            const stepJobThrottler = stepJobThrottlerWithLoggerOf(clock, new FakeDeviceStateReader(nominalState()), logger);

            await stepJobThrottler.askPermission(noModelRequirements(), ExecutionMode.Background);
            await stepJobThrottler.reportFinished(new FinishedStepJob(StepKey.Vad, 10000, true));

            expect(logger.debug).toHaveBeenCalledWith(
                '[StepJobThrottler] finished step job closed',
                expect.objectContaining({ step: StepKey.Vad, pace: Pace.Normal, durationMs: 10000, pauseMs: 0 }),
            );
        });

        it('logs each cooling probe with the delay slept and the learned next one', async () => {
            const clock = new ManualClock();
            const logger = makeLogger();
            const signals = new FakeDeviceStateReader(severeState());
            const stepJobThrottler = stepJobThrottlerWithLoggerOf(clock, signals, logger);

            const firstWait = await stepJobThrottler.askPermission(noModelRequirements(), ExecutionMode.Background);
            clock.advance(8000);
            await PermissionAssertion.assertWaiting(firstWait).elapsed;
            await stepJobThrottler.askPermission(noModelRequirements(), ExecutionMode.Background);

            expect(logger.debug).toHaveBeenCalledWith(
                '[StepJobThrottler] cooling probe',
                expect.objectContaining({
                    wokenBy: WaitTrigger.Delay,
                    sleptDelayMs: 8000,
                    isStillStrained: true,
                    nextDelayMs: 12000,
                }),
            );
        });
    });

    describe('the learned calibration', () => {
        it('stamps the calibration reading with the repository device identity', () => {
            const stepJobThrottler = stepJobThrottlerWith(new ManualClock(), new FakeDeviceStateReader(nominalState()));

            const reading = stepJobThrottler.getCalibration();

            expect(reading.getModelId()).toBe('test-model');
            expect(reading.getPlatform()).toBe('test-platform');
        });

        it('restores a persisted calibration into the learned ratios and the baseline', async () => {
            const clock = new ManualClock();
            const signals = new FakeDeviceStateReader(warmState());
            const stepJobThrottler = stepJobThrottlerWith(clock, signals);
            stepJobThrottler.restoreCalibration(
                new AdaptiveDutyCycleCalibration({
                    modelId: 'iPad8,10',
                    platform: 'iPadOS',
                    updatedAt: dayjs.utc('2026-12-19T00:00:00.000Z'),
                    chargingRatio: 0.2,
                    chargingSessionsObserved: 1,
                    batteryRatio: 0.3,
                    batterySessionsObserved: 2,
                    baselineLongRtf: 0.9,
                }),
            );

            const reading = stepJobThrottler.getCalibration();
            expect(reading.getBatteryRatio()).toBe(0.3);
            expect(reading.getBatterySessionsObserved()).toBe(2);
            expect(reading.getBaselineLongRtf()).toBe(0.9);

            await stepJobThrottler.askPermission(noModelRequirements(), ExecutionMode.Background);
            await stepJobThrottler.reportFinished(new FinishedStepJob(StepKey.Vad, 10000, true));
            const answer = await stepJobThrottler.askPermission(noModelRequirements(), ExecutionMode.Background);

            expect(PermissionAssertion.assertWaiting(answer).reason).toBe(WaitReason.CooldownPause);
            expect(pendingDurations(clock)).toEqual([3000]);
        });

        it('resetLearning returns the learned state to neutral and keeps the cooldown debt', async () => {
            const clock = new ManualClock();
            const stepJobThrottler = stepJobThrottlerWith(clock, new FakeDeviceStateReader(warmState()));
            stepJobThrottler.restoreCalibration(
                new AdaptiveDutyCycleCalibration({
                    modelId: 'iPad8,10',
                    platform: 'iPadOS',
                    updatedAt: dayjs.utc('2026-12-19T00:00:00.000Z'),
                    chargingRatio: 0.2,
                    chargingSessionsObserved: 1,
                    batteryRatio: 0.3,
                    batterySessionsObserved: 2,
                    baselineLongRtf: 0.9,
                }),
            );
            await stepJobThrottler.askPermission(noModelRequirements(), ExecutionMode.Background);
            await stepJobThrottler.reportFinished(new FinishedStepJob(StepKey.Vad, 10000, true));

            stepJobThrottler.resetLearning();

            const reading = stepJobThrottler.getCalibration();
            expect(reading.getBatteryRatio()).toBe(LearnedCalibration.NEUTRAL_RATIO);
            expect(reading.getBatterySessionsObserved()).toBe(0);
            expect(reading.getBaselineLongRtf()).toBeNull();
            const answer = await stepJobThrottler.askPermission(noModelRequirements(), ExecutionMode.Background);
            expect(PermissionAssertion.assertWaiting(answer).reason).toBe(WaitReason.CooldownPause);
            expect(pendingDurations(clock)).toEqual([3000]);
        });

        it('resetLearning leaves the strain latch engaged', async () => {
            const clock = new ManualClock();
            const activity = new PipelineActivity();
            const signals = new FakeDeviceStateReader(
                new DeviceState(
                    new ThermalReading(ThermalStatus.Nominal, 0.9, true),
                    new PowerReading(false, false, 1.0),
                    false,
                    roomyMemory(),
                ),
            );
            const stepJobThrottler = stepJobThrottlerWith(clock, signals, new CountingLoader(), activity);
            await stepJobThrottler.askPermission(noModelRequirements(), ExecutionMode.Background);
            expect(activity.getReading().pace).toBe(Pace.Gentle);
            await stepJobThrottler.reportFinished(new FinishedStepJob(StepKey.Vad, 0, true));

            stepJobThrottler.resetLearning();
            signals.setState(new DeviceState(
                new ThermalReading(ThermalStatus.Nominal, 0.75, true),
                new PowerReading(false, false, 1.0),
                false,
                roomyMemory(),
            ));
            await stepJobThrottler.askPermission(noModelRequirements(), ExecutionMode.Background);

            expect(activity.getReading().pace).toBe(Pace.Gentle);
        });

        it('answers the pass report with the folded calibration when the pass ends', async () => {
            const clock = new ManualClock();
            const stepJobThrottler = stepJobThrottlerWith(clock, new FakeDeviceStateReader(nominalState()));

            await stepJobThrottler.askPermission(noModelRequirements(), ExecutionMode.Background);
            await stepJobThrottler.reportFinished(new FinishedStepJob(StepKey.Vad, 10000, true));

            const report = await stepJobThrottler.endPass();

            expect(report.nbStepJobsByThermalStatus[ThermalStatus.Nominal]).toBe(1);
            expect(report.lastCooldownFactor).toBe(0);
            expect(report.calibration.getModelId()).toBe('test-model');
            expect(report.calibration.getBatterySessionsObserved()).toBe(1);
            expect(report.calibration.getChargingSessionsObserved()).toBe(0);
        });

        it('endPass folds the pass into the learned calibration and persists it', async () => {
            const clock = new ManualClock();
            const logger = makeLogger();
            const saveCalibration = jest.fn(async (calibration: AdaptiveDutyCycleCalibration): Promise<AdaptiveDutyCycleCalibration> => calibration);
            const repository = {
                getModelId: jest.fn((): string => 'test-model'),
                getPlatform: jest.fn((): string => 'test-platform'),
                loadCalibration: jest.fn(async (): Promise<AdaptiveDutyCycleCalibration | null> => null),
                saveCalibration,
                deleteCalibration: jest.fn(async (): Promise<void> => undefined),
            } as unknown as AdaptiveDutyCycleCalibrationRepository;
            const stepJobThrottler = makeStepJobThrottler(
                new FakeDeviceStateReader(nominalState()),
                pacePolicyOf(true),
                clock,
                new Reserver(new ModelCache(new CountingLoader()), async () => false),
                logger,
                undefined,
                repository,
            );
            await stepJobThrottler.askPermission(noModelRequirements(), ExecutionMode.Background);
            await stepJobThrottler.reportFinished(new FinishedStepJob(StepKey.Vad, 10000, true));

            await stepJobThrottler.endPass();

            expect(saveCalibration).toHaveBeenCalledTimes(1);
            const saved = saveCalibration.mock.calls[0][0] as AdaptiveDutyCycleCalibration;
            expect(saved.getBatterySessionsObserved()).toBe(1);
            expect(saved.getBatteryRatio()).toBe(LearnedCalibration.NEUTRAL_RATIO);
            expect(saved.getUpdatedAt().valueOf()).toBe(clock.now());
        });

        it('endPass logs a calibration save failure without rethrowing', async () => {
            const logger = makeLogger();
            const repository = {
                getModelId: jest.fn((): string => 'test-model'),
                getPlatform: jest.fn((): string => 'test-platform'),
                loadCalibration: jest.fn(async (): Promise<AdaptiveDutyCycleCalibration | null> => null),
                saveCalibration: jest.fn(async (): Promise<AdaptiveDutyCycleCalibration> => {
                    throw new Error('disk full');
                }),
                deleteCalibration: jest.fn(async (): Promise<void> => undefined),
            } as unknown as AdaptiveDutyCycleCalibrationRepository;
            const stepJobThrottler = makeStepJobThrottler(
                new FakeDeviceStateReader(nominalState()),
                pacePolicyOf(true),
                new ManualClock(),
                new Reserver(new ModelCache(new CountingLoader()), async () => false),
                logger,
                undefined,
                repository,
            );

            const report = await stepJobThrottler.endPass();

            expect(report.calibration.getBatterySessionsObserved()).toBe(0);
            expect(logger.warn).toHaveBeenCalledWith('[StepJobThrottler] adaptive profile save failed', {
                message: 'disk full',
            });
        });

        it('unloads the capabilities for a stale session and logs the outcome', async () => {
            const logger = makeLogger();
            const unloadCapabilities = jest.fn(async (): Promise<void> => {});
            const reserver = { unloadCapabilities } as unknown as Reserver;
            const stepJobThrottler = makeStepJobThrottler(
                new FakeDeviceStateReader(nominalState()),
                pacePolicyOf(true),
                new ManualClock(),
                reserver,
                logger,
            );

            await stepJobThrottler.unloadCapabilitiesForStaleSession(['asr']);

            expect(unloadCapabilities).toHaveBeenCalledWith(['asr']);
            expect(logger.warn).toHaveBeenCalledWith(
                '[StepJobThrottler] stale native session: model capabilities unloaded for a fresh reload',
                { capabilities: ['asr'] },
            );
        });

        it('logs a failed stale unload without throwing', async () => {
            const logger = makeLogger();
            const reserver = {
                unloadCapabilities: jest.fn(async (): Promise<void> => {
                    throw new Error('unload failed');
                }),
            } as unknown as Reserver;
            const stepJobThrottler = makeStepJobThrottler(
                new FakeDeviceStateReader(nominalState()),
                pacePolicyOf(true),
                new ManualClock(),
                reserver,
                logger,
            );

            await expect(stepJobThrottler.unloadCapabilitiesForStaleSession(['asr'])).resolves.toBeUndefined();

            expect(logger.warn).toHaveBeenCalledWith('[StepJobThrottler] stale capability unload failed', {
                capabilities: ['asr'],
                message: 'unload failed',
            });
        });
    });

});
