/**
 * The throttle admission desk (docs/plan-compute-budget.md § 2 and § 5): the
 * duty-cycle pause surfaces as a waiting answer at the next request (its
 * remaining part only), a memory-pressured reading waits without loading the
 * model (a tight but quiet device loads), the accelerator is only taken when
 * possible AND available, threads stay 'default', and a reserved model is
 * never unloaded before the report. The state machine keeps one job in
 * flight at most and a wait, a failure or an interrupted worker never leaves
 * a phantom job behind. One manual clock, one counting loader: no real model,
 * no real time.
 */

import type { AppLogger } from '@/Core/AppLogger';
import { ModelUnavailableException, PipelineException } from '@/Exception';
import { ExecutionMode } from '@/Entity/ExecutionMode';
import { StepKey } from '@/Entity/StepKey';
import { Throttle } from '@/Pipeline/Throttle/Throttle';
import { CoolingDelayEstimator } from '@/Pipeline/Throttle/CoolingDelayEstimator';
import { JobResult } from '@/Pipeline/Throttle/Value/JobResult';
import { ModelCache, type ModelLoader } from '@/Pipeline/ModelLoading/ModelCache';
import { JobResourcePreparer } from '@/Pipeline/Throttle/JobResourcePreparer';
import { WaitReason, RefusedReason } from '@/Pipeline/Throttle/Value/JobAdmission';
import { ExecutionBackend } from '@/Pipeline/Throttle/Value/ComputeTarget';
import { StepRequirements } from '@/Pipeline/Throttle/Value/StepRequirements';
import { PacePolicy } from '@/Pipeline/Throttle/PacePolicy';
import { PaceSettings } from '@/Pipeline/Throttle/Value/PaceSettings';
import { DutyCyclePauseCalculator } from '@/Pipeline/Throttle/DutyCyclePauseCalculator';
import { DeviceStrainMonitor } from '@/Pipeline/Throttle/DeviceStrainMonitor';
import { ThermalStatus } from '@/Pipeline/DeviceState/Value/ThermalStatus';
import { DeviceState } from '@/Pipeline/DeviceState/Value/DeviceState';
import { ResumeCondition } from '@/Pipeline/Throttle/Value/ResumeCondition';
import { CoolingWakeSource } from '@/Pipeline/Throttle/Value/CoolingWakeSource';
import { Pace } from '@/Pipeline/Throttle/Value/Pace';
import { PipelineActivity } from '@/Pipeline/Orchestration/PipelineActivity';
import { AdmissionAssertion } from './AdmissionAssertion';
import {
    ManualClock,
    FakeDeviceStateReader,
    memoryOf,
    nominalState,
    pressuredMemory,
    roomyMemory,
    warmState,
} from './ThrottleTestHarness';

const makeLogger = (): AppLogger => ({ debug: jest.fn(), error: jest.fn(), info: jest.fn(), warn: jest.fn() } as unknown as AppLogger);

const pendingDurations = (clock: ManualClock): readonly number[] =>
    clock.getPendingSleeps().map((sleep) => sleep.durationMs);

const noModelRequirements = (): StepRequirements => new StepRequirements({ capabilities: [], estimatedRamBytes: 0, canUseAccelerator: false });
const asrRequirements = (): StepRequirements => new StepRequirements({ capabilities: ['asr-model'], estimatedRamBytes: 2_000_000_000, canUseAccelerator: false });
const heavyRequirements = (): StepRequirements => new StepRequirements({ capabilities: ['model-b'], estimatedRamBytes: 2_500_000_000, canUseAccelerator: false });
const modelARequirements = (): StepRequirements =>
    new StepRequirements({ capabilities: ['model-a'], estimatedRamBytes: 2_000_000_000, canUseAccelerator: false });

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

const preferencesOf = (isGentleDuringRecordingEnabled: boolean): PaceSettings => new PaceSettings(isGentleDuringRecordingEnabled);

const pacePolicyOf = (isGentleDuringRecordingEnabled: boolean): PacePolicy =>
    new PacePolicy(preferencesOf(isGentleDuringRecordingEnabled), new DutyCyclePauseCalculator(), new DeviceStrainMonitor());

const gentleState = (): DeviceState => {
    // Moderate on battery: the row that still grants Gentle after the Light alignment.
    return new DeviceState(ThermalStatus.Moderate, null, false, false, false, false, 1.0, roomyMemory());
};

const severeState = (): DeviceState => {
    return new DeviceState(ThermalStatus.Severe, null, false, false, false, false, 1.0, roomyMemory());
};

/** Nominal or light thermal, power saver on, optionally mid-recording. */
const powerSaverStateOf = (thermalStatus: ThermalStatus, isRecordingInProgress: boolean): DeviceState => {
    return new DeviceState(thermalStatus, null, false, isRecordingInProgress, false, true, 1.0, roomyMemory());
};

/** On battery at the given level, never plugged. */
const batteryStateOf = (level: number, thermalStatus: ThermalStatus): DeviceState => {
    return new DeviceState(thermalStatus, null, false, false, false, false, level, roomyMemory());
};

/** A throttle over the given clock and signals, with the Gentle recording
 * setting enabled and an observing activity by default. */
const throttleWith = (
    clock: ManualClock,
    signals: FakeDeviceStateReader,
    loader: ModelLoader = new CountingLoader(),
    activity: PipelineActivity = new PipelineActivity(),
): Throttle =>
    new Throttle(
        signals,
        pacePolicyOf(true),
        clock,
        new JobResourcePreparer(new ModelCache(loader), async () => false, clock),
        makeLogger(),
        new CoolingDelayEstimator(),
        activity,
    );

describe('Throttle', () => {
    describe('the duty-cycle pause', () => {
        it('a Gentle 20 s job waits 10 s before the next request (the required manual-clock test)', async () => {
            const clock = new ManualClock();
            const signals = new FakeDeviceStateReader(gentleState());
            const throttle = new Throttle(
                signals,
                pacePolicyOf(true),
                clock,
                new JobResourcePreparer(new ModelCache(new CountingLoader()), async () => false, clock),
                makeLogger(),
                new CoolingDelayEstimator(),
            );

            const granted = await throttle.askToRun(noModelRequirements(), ExecutionMode.Background);
            AdmissionAssertion.assertGranted(granted);
            await throttle.reportFinishedJob(StepKey.Vad, new JobResult(20000, true));

            const answer = await throttle.askToRun(noModelRequirements(), ExecutionMode.Background);

            AdmissionAssertion.assertWaiting(answer);
            expect(AdmissionAssertion.assertWaiting(answer).plan.reason).toBe(WaitReason.CooldownPause);
            expect(pendingDurations(clock)).toEqual([10000]);
        });

        it('the pause is capped at 15 s', async () => {
            const clock = new ManualClock();
            const signals = new FakeDeviceStateReader(gentleState());
            const throttle = new Throttle(
                signals,
                pacePolicyOf(true),
                clock,
                new JobResourcePreparer(new ModelCache(new CountingLoader()), async () => false, clock),
                makeLogger(),
                new CoolingDelayEstimator(),
            );

            await throttle.askToRun(noModelRequirements(), ExecutionMode.Background);
            await throttle.reportFinishedJob(StepKey.Vad, new JobResult(60000, true));

            const answer = await throttle.askToRun(noModelRequirements(), ExecutionMode.Background);

            AdmissionAssertion.assertWaiting(answer);
            expect(pendingDurations(clock)).toEqual([DutyCyclePauseCalculator.MAX_PAUSE_MS]);
        });

        it('a job in the warm regime waits 10 % of its duration before the next request', async () => {
            const clock = new ManualClock();
            const signals = new FakeDeviceStateReader(warmState());
            const throttle = new Throttle(
                signals,
                pacePolicyOf(true),
                clock,
                new JobResourcePreparer(new ModelCache(new CountingLoader()), async () => false, clock),
                makeLogger(),
                new CoolingDelayEstimator(),
            );

            await throttle.askToRun(noModelRequirements(), ExecutionMode.Background);
            await throttle.reportFinishedJob(StepKey.Vad, new JobResult(10000, true));

            const answer = await throttle.askToRun(noModelRequirements(), ExecutionMode.Background);

            AdmissionAssertion.assertWaiting(answer);
            expect(pendingDurations(clock)).toEqual([1000]);
        });

        it('a cold Normal job owes no cooldown pause', async () => {
            const clock = new ManualClock();
            const signals = new FakeDeviceStateReader(nominalState());
            const throttle = new Throttle(
                signals,
                pacePolicyOf(true),
                clock,
                new JobResourcePreparer(new ModelCache(new CountingLoader()), async () => false, clock),
                makeLogger(),
                new CoolingDelayEstimator(),
            );

            await throttle.askToRun(noModelRequirements(), ExecutionMode.Background);
            await throttle.reportFinishedJob(StepKey.Vad, new JobResult(10000, true));

            const answer = await throttle.askToRun(noModelRequirements(), ExecutionMode.Background);

            AdmissionAssertion.assertGranted(answer);
            expect(pendingDurations(clock)).toEqual([]);
        });

        it('the now throttle never waits for a pause', async () => {
            const clock = new ManualClock();
            const signals = new FakeDeviceStateReader(nominalState());
            const throttle = new Throttle(
                signals,
                pacePolicyOf(true),
                new ManualClock(),
                new JobResourcePreparer(new ModelCache(new CountingLoader()), async () => false, clock),
                makeLogger(),
                new CoolingDelayEstimator(),
            );

            const granted = await throttle.askToRun(noModelRequirements(), ExecutionMode.Now);
            await throttle.reportFinishedJob(StepKey.Vad, new JobResult(20000, true));

            const next = await throttle.askToRun(noModelRequirements(), ExecutionMode.Now);

            AdmissionAssertion.assertGranted(granted);
            AdmissionAssertion.assertGranted(next);
            expect(pendingDurations(clock)).toEqual([]);
        });
    });

    describe('the battery rules', () => {
        it('a duty battery under the low level waits on the charger with the battery reason', async () => {
            const signals = new FakeDeviceStateReader(
                new DeviceState(ThermalStatus.Nominal, null, false, false, false, false, 0.1, roomyMemory()),
            );
            const throttle = new Throttle(
                signals,
                pacePolicyOf(true),
                new ManualClock(),
                new JobResourcePreparer(new ModelCache(new CountingLoader()), async () => false, new ManualClock()),
                makeLogger(),
                new CoolingDelayEstimator(),
            );

            const answer = await throttle.askToRun(noModelRequirements(), ExecutionMode.Background);

            AdmissionAssertion.assertWaiting(answer);
            expect(AdmissionAssertion.assertWaiting(answer).plan.reason).toBe(WaitReason.BatteryLow);
        });

        it('the now throttle waits on the charger below the critical battery level', async () => {
            const signals = new FakeDeviceStateReader(
                new DeviceState(ThermalStatus.Nominal, null, false, false, false, false, 0.05, roomyMemory()),
            );
            const throttle = new Throttle(
                signals,
                pacePolicyOf(true),
                new ManualClock(),
                new JobResourcePreparer(new ModelCache(new CountingLoader()), async () => false, new ManualClock()),
                makeLogger(),
                new CoolingDelayEstimator(),
            );

            const answer = await throttle.askToRun(noModelRequirements(), ExecutionMode.Now);

            AdmissionAssertion.assertWaiting(answer);
            expect(AdmissionAssertion.assertWaiting(answer).plan.reason).toBe(WaitReason.BatteryLow);
        });

        it('the now throttle ignores the battery level while charging', async () => {
            const signals = new FakeDeviceStateReader(
                new DeviceState(ThermalStatus.Nominal, null, false, false, true, false, 0.05, roomyMemory()),
            );
            const throttle = new Throttle(
                signals,
                pacePolicyOf(true),
                new ManualClock(),
                new JobResourcePreparer(new ModelCache(new CountingLoader()), async () => false, new ManualClock()),
                makeLogger(),
                new CoolingDelayEstimator(),
            );

            const answer = await throttle.askToRun(noModelRequirements(), ExecutionMode.Now);

            AdmissionAssertion.assertGranted(answer);
        });

        it('the now throttle never adjusts on an unknown battery level', async () => {
            const signals = new FakeDeviceStateReader(
                new DeviceState(ThermalStatus.Nominal, null, false, false, false, false, null, roomyMemory()),
            );
            const throttle = new Throttle(
                signals,
                pacePolicyOf(true),
                new ManualClock(),
                new JobResourcePreparer(new ModelCache(new CountingLoader()), async () => false, new ManualClock()),
                makeLogger(),
                new CoolingDelayEstimator(),
            );

            const answer = await throttle.askToRun(noModelRequirements(), ExecutionMode.Now);

            AdmissionAssertion.assertGranted(answer);
        });
    });

    describe('the execution mode rules', () => {
        it('an OnCharge item on battery waits without loading its model', async () => {
            const loader = new CountingLoader();
            const clock = new ManualClock();
            const signals = new FakeDeviceStateReader(nominalState());
            const throttle = new Throttle(
                signals,
                pacePolicyOf(true),
                clock,
                new JobResourcePreparer(new ModelCache(loader), async () => false, clock),
                makeLogger(),
                new CoolingDelayEstimator(),
            );

            const answer = await throttle.askToRun(asrRequirements(), ExecutionMode.OnCharge);

            AdmissionAssertion.assertWaiting(answer);
            expect(AdmissionAssertion.assertWaiting(answer).plan.reason).toBe(WaitReason.ChargingRequired);
            expect(loader.nbLoadsPerCapability.size).toBe(0);
            signals.plug();
            await AdmissionAssertion.assertWaiting(answer).plan.until;
            expect(pendingDurations(clock)).toEqual([]);
        });

        it('an OnCharge item runs once the phone is plugged', async () => {
            const signals = new FakeDeviceStateReader(nominalState());
            const throttle = new Throttle(
                signals,
                pacePolicyOf(true),
                new ManualClock(),
                new JobResourcePreparer(new ModelCache(new CountingLoader()), async () => false, new ManualClock()),
                makeLogger(),
                new CoolingDelayEstimator(),
            );

            const answer = await throttle.askToRun(asrRequirements(), ExecutionMode.OnCharge);
            AdmissionAssertion.assertWaiting(answer);
            signals.plug();

            const granted = await throttle.askToRun(asrRequirements(), ExecutionMode.OnCharge);

            AdmissionAssertion.assertGranted(granted);
        });

        it('the QueueItem mode decides, not the requirements: the same requirements wait on OnCharge and run on Background', async () => {
            const signals = new FakeDeviceStateReader(nominalState());
            const throttle = new Throttle(
                signals,
                pacePolicyOf(true),
                new ManualClock(),
                new JobResourcePreparer(new ModelCache(new CountingLoader()), async () => false, new ManualClock()),
                makeLogger(),
                new CoolingDelayEstimator(),
            );

            const answer = await throttle.askToRun(asrRequirements(), ExecutionMode.OnCharge);
            AdmissionAssertion.assertWaiting(answer);
            expect(AdmissionAssertion.assertWaiting(answer).plan.reason).toBe(WaitReason.ChargingRequired);

            const granted = await throttle.askToRun(asrRequirements(), ExecutionMode.Background);

            AdmissionAssertion.assertGranted(granted);
        });

        it('a Background item ignores the charging state', async () => {
            const signals = new FakeDeviceStateReader(nominalState());
            const throttle = new Throttle(
                signals,
                pacePolicyOf(true),
                new ManualClock(),
                new JobResourcePreparer(new ModelCache(new CountingLoader()), async () => false, new ManualClock()),
                makeLogger(),
                new CoolingDelayEstimator(),
            );

            const answer = await throttle.askToRun(noModelRequirements(), ExecutionMode.Background);

            AdmissionAssertion.assertGranted(answer);
        });

        it('a Live item outside a recording waits until the next session', async () => {
            const clock = new ManualClock();
            const signals = new FakeDeviceStateReader(nominalState());
            const throttle = new Throttle(
                signals,
                pacePolicyOf(true),
                clock,
                new JobResourcePreparer(new ModelCache(new CountingLoader()), async () => false, clock),
                makeLogger(),
                new CoolingDelayEstimator(),
            );

            const answer = await throttle.askToRun(asrRequirements(), ExecutionMode.Live);

            AdmissionAssertion.assertWaiting(answer);
            expect(AdmissionAssertion.assertWaiting(answer).plan.reason).toBe(WaitReason.WaitingForRecording);
            expect(pendingDurations(clock)).toEqual([30000]);
        });

        it('a Live item inside a recording runs', async () => {
            const signals = new FakeDeviceStateReader(
                new DeviceState(ThermalStatus.Nominal, null, false, true, false, false, 1.0, roomyMemory()),
            );
            const throttle = new Throttle(
                signals,
                pacePolicyOf(true),
                new ManualClock(),
                new JobResourcePreparer(new ModelCache(new CountingLoader()), async () => false, new ManualClock()),
                makeLogger(),
                new CoolingDelayEstimator(),
            );

            const answer = await throttle.askToRun(asrRequirements(), ExecutionMode.Live);

            AdmissionAssertion.assertGranted(answer);
        });
    });

    describe('the cooling probe', () => {
        it('converges the probe to the cap on a still-strained device and shrinks it once cooled', async () => {
            const clock = new ManualClock();
            const signals = new FakeDeviceStateReader(
                new DeviceState(ThermalStatus.Severe, null, false, false, false, false, 1.0, roomyMemory()),
            );
            const throttle = new Throttle(
                signals,
                pacePolicyOf(true),
                clock,
                new JobResourcePreparer(new ModelCache(new CountingLoader()), async () => false, clock),
                makeLogger(),
                new CoolingDelayEstimator(),
            );

            const firstWait = await throttle.askToRun(noModelRequirements(), ExecutionMode.Now);
            AdmissionAssertion.assertWaiting(firstWait);
            expect(pendingDurations(clock)).toEqual([8000]);
            clock.advance(8000);

            await throttle.askToRun(noModelRequirements(), ExecutionMode.Now);
            expect(pendingDurations(clock)).toEqual([12000]);
            clock.advance(12000);

            // still strained: 18 s, then the 20 s cap
            await throttle.askToRun(noModelRequirements(), ExecutionMode.Now);
            expect(pendingDurations(clock)).toEqual([18000]);
            clock.advance(18000);
            await throttle.askToRun(noModelRequirements(), ExecutionMode.Now);
            expect(pendingDurations(clock)).toEqual([20000]);
            clock.advance(20000);
            await throttle.askToRun(noModelRequirements(), ExecutionMode.Now);
            expect(pendingDurations(clock)).toEqual([20000]);
            clock.advance(20000);

            // the device cooled: the grant lands, the shrink applies once
            signals.setState(nominalState());
            const granted = await throttle.askToRun(noModelRequirements(), ExecutionMode.Now);
            AdmissionAssertion.assertGranted(granted);
            await throttle.reportFinishedJob(StepKey.Vad, new JobResult(1000, true));

            signals.setState(new DeviceState(ThermalStatus.Severe, null, false, false, false, false, 1.0, roomyMemory()));
            await throttle.askToRun(noModelRequirements(), ExecutionMode.Now);

            // round(20000 × 0.5): the cooled answer shrank the probe, and the
            // grant consumed the flag (no double shrink)
            expect(pendingDurations(clock)).toEqual([10000]);
        });

        it('counts a wait that is not thermal as a cooled one', async () => {
            const clock = new ManualClock();
            const signals = new FakeDeviceStateReader(
                new DeviceState(ThermalStatus.Severe, null, false, false, false, false, 1.0, roomyMemory()),
            );
            const throttle = new Throttle(
                signals,
                pacePolicyOf(true),
                clock,
                new JobResourcePreparer(new ModelCache(new CountingLoader()), async () => false, clock),
                makeLogger(),
                new CoolingDelayEstimator(),
            );

            await throttle.askToRun(noModelRequirements(), ExecutionMode.Now);
            expect(pendingDurations(clock)).toEqual([8000]);
            clock.advance(8000);

            // the thermal reason lifted but a battery hold waits instead: the
            // tension is gone, the shrink applies (8 s × 0.5 floors at 8 s)
            signals.setState(
                new DeviceState(ThermalStatus.Nominal, null, false, false, false, false, 0.05, roomyMemory()),
            );
            const batteryWait = await throttle.askToRun(noModelRequirements(), ExecutionMode.Now);
            AdmissionAssertion.assertWaiting(batteryWait);
            expect(AdmissionAssertion.assertWaiting(batteryWait).plan.reason).toBe(WaitReason.BatteryLow);

            signals.setState(
                new DeviceState(ThermalStatus.Severe, null, false, false, false, false, 0.05, roomyMemory()),
            );
            await throttle.askToRun(noModelRequirements(), ExecutionMode.Now);
            expect(pendingDurations(clock)).toEqual([8000]);
        });

        it('the native thermal event wakes a 20 s probe early and the job leaves at once', async () => {
            const clock = new ManualClock();
            const signals = new FakeDeviceStateReader(severeState());
            const logger = makeLogger();
            const throttle = new Throttle(
                signals,
                pacePolicyOf(true),
                clock,
                new JobResourcePreparer(new ModelCache(new CountingLoader()), async () => false, clock),
                logger,
                new CoolingDelayEstimator(),
            );

            // climb the probe: 8 -> 12 -> 18 -> 20 s (cap) on a still-strained device
            await throttle.askToRun(noModelRequirements(), ExecutionMode.Background);
            clock.advance(8000);
            await throttle.askToRun(noModelRequirements(), ExecutionMode.Background);
            clock.advance(12000);
            await throttle.askToRun(noModelRequirements(), ExecutionMode.Background);
            clock.advance(18000);
            const probeWait = await throttle.askToRun(noModelRequirements(), ExecutionMode.Background);
            expect(pendingDurations(clock)).toEqual([20000]);

            // the native level event lands 12 s in: the wait resolves at once,
            // the listener unsubscribes, and the next request leaves with no
            // further sleep
            clock.advance(12000);
            signals.emitThermalDrop(ThermalStatus.Light);
            await AdmissionAssertion.assertWaiting(probeWait).plan.until;
            expect(signals.getNbCoolingListeners()).toBe(0);

            const granted = await throttle.askToRun(noModelRequirements(), ExecutionMode.Background);
            AdmissionAssertion.assertGranted(granted);
            expect(logger.debug).toHaveBeenCalledWith(
                '[Throttle] cooling probe',
                expect.objectContaining({
                    wokenBy: CoolingWakeSource.ThermalEvent,
                    sleptDelayMs: 20000,
                    isStillStrained: false,
                    nextDelayMs: 10000,
                }),
            );
        });

        it('a thermal event waking a cooling wait leaves the duty pause deadline to pay', async () => {
            const clock = new ManualClock();
            const signals = new FakeDeviceStateReader(gentleState());
            const throttle = throttleWith(clock, signals);

            const granted = await throttle.askToRun(noModelRequirements(), ExecutionMode.Background);
            AdmissionAssertion.assertGranted(granted);
            await throttle.reportFinishedJob(StepKey.Vad, new JobResult(20000, true));

            // the device turns severe: the cooling wait arms on the native event
            signals.setState(severeState());
            const cooling = await throttle.askToRun(noModelRequirements(), ExecutionMode.Background);
            AdmissionAssertion.assertWaiting(cooling);

            // the event lands 5 s in - the 10 s duty deadline is still running
            clock.advance(5000);
            signals.emitThermalDrop(ThermalStatus.Nominal);
            await AdmissionAssertion.assertWaiting(cooling).plan.until;

            // back to nominal the job is admissible, but the remaining 5 s
            // of the pause survive the early wake
            signals.setState(nominalState());
            const pause = await throttle.askToRun(noModelRequirements(), ExecutionMode.Background);
            AdmissionAssertion.assertWaiting(pause);
            expect(AdmissionAssertion.assertWaiting(pause).plan.reason).toBe(WaitReason.CooldownPause);

            // the deadline runs to its end - the orphaned 8 s probe timer of
            // the early wake is a no-op, like the charger wait's guard delay
            clock.advance(5000);
            const admissible = await throttle.askToRun(noModelRequirements(), ExecutionMode.Background);
            AdmissionAssertion.assertGranted(admissible);
        });

        it('a probe that wins the race unsubscribes the thermal listener', async () => {
            const clock = new ManualClock();
            const signals = new FakeDeviceStateReader(severeState());
            const throttle = throttleWith(clock, signals);

            const cooling = await throttle.askToRun(noModelRequirements(), ExecutionMode.Background);
            expect(signals.getNbCoolingListeners()).toBe(1);

            clock.advance(8000);
            await AdmissionAssertion.assertWaiting(cooling).plan.until;
            expect(signals.getNbCoolingListeners()).toBe(0);

            // a late drop has nothing left to resolve
            signals.emitThermalDrop(ThermalStatus.Nominal);
            expect(signals.getNbCoolingListeners()).toBe(0);
        });

        it('a Nominal headroom wait probes on the delay alone, never subscribing', async () => {
            const clock = new ManualClock();
            const signals = new FakeDeviceStateReader(
                new DeviceState(ThermalStatus.Nominal, 0.75, true, true, false, false, 1.0, roomyMemory()),
            );
            const throttle = throttleWith(clock, signals);

            // a recording mid-flight with a strained measured headroom: on
            // Nominal no level event can ever come, so the wait stays
            // probe-only
            const waiting = await throttle.askToRun(noModelRequirements(), ExecutionMode.Background);

            AdmissionAssertion.assertWaiting(waiting);
            expect(AdmissionAssertion.assertWaiting(waiting).plan.reason).toBe(WaitReason.ThermalHeadroomLow);
            expect(pendingDurations(clock)).toEqual([8000]);
            expect(signals.getNbCoolingListeners()).toBe(0);
        });
    });

    describe('the now rules', () => {
        it('the now throttle waits on cooling past a Severe-or-worse state', async () => {
            const signals = new FakeDeviceStateReader(
                new DeviceState(ThermalStatus.Severe, null, false, false, false, false, 1.0, roomyMemory()),
            );
            const throttle = new Throttle(
                signals,
                pacePolicyOf(true),
                new ManualClock(),
                new JobResourcePreparer(new ModelCache(new CountingLoader()), async () => false, new ManualClock()),
                makeLogger(),
                new CoolingDelayEstimator(),
            );

            const answer = await throttle.askToRun(noModelRequirements(), ExecutionMode.Now);

            AdmissionAssertion.assertWaiting(answer);
            expect(AdmissionAssertion.assertWaiting(answer).plan.reason).toBe(WaitReason.ThermalSevereOrWorse);
        });

        it('the now throttle refuses while a recording is in progress', async () => {
            const signals = new FakeDeviceStateReader(
                new DeviceState(ThermalStatus.Nominal, null, false, true, false, false, 1.0, roomyMemory()),
            );
            const throttle = new Throttle(
                signals,
                pacePolicyOf(true),
                new ManualClock(),
                new JobResourcePreparer(new ModelCache(new CountingLoader()), async () => false, new ManualClock()),
                makeLogger(),
                new CoolingDelayEstimator(),
            );

            const answer = await throttle.askToRun(noModelRequirements(), ExecutionMode.Now);

            AdmissionAssertion.assertRefused(answer);
            expect(AdmissionAssertion.assertRefused(answer).reason).toBe(RefusedReason.RecordingInProgress);
        });
    });

    describe('the model and memory checks', () => {
        it('a missing model loads once and stays loaded across requests', async () => {
            const loader = new CountingLoader();
            const signals = new FakeDeviceStateReader(nominalState());
            const throttle = new Throttle(
                signals,
                pacePolicyOf(true),
                new ManualClock(),
                new JobResourcePreparer(new ModelCache(loader), async () => false, new ManualClock()),
                makeLogger(),
                new CoolingDelayEstimator(),
            );

            const granted = await throttle.askToRun(asrRequirements(), ExecutionMode.Now);
            const models = AdmissionAssertion.assertGranted(granted).models;
            await throttle.reportFinishedJob(StepKey.Asr, new JobResult(1000, true));
            const regranted = await throttle.askToRun(asrRequirements(), ExecutionMode.Now);

            AdmissionAssertion.assertGranted(granted);
            expect(loader.nbLoadsPerCapability.get('asr-model')).toBe(1);
            expect(models.get<{ capability: string }>('asr-model').capability).toBe('asr-model');
            AdmissionAssertion.assertGranted(regranted);
            expect(loader.nbLoadsPerCapability.get('asr-model')).toBe(1);
        });

        it('a memory-tight but pressure-free reading loads the model', async () => {
            const loader = new CountingLoader();
            const signals = new FakeDeviceStateReader(
                new DeviceState(ThermalStatus.Nominal, null, false, false, false, false, 1.0, memoryOf(1_000_000_000)),
            );
            const throttle = new Throttle(
                signals,
                pacePolicyOf(true),
                new ManualClock(),
                new JobResourcePreparer(new ModelCache(loader), async () => false, new ManualClock()),
                makeLogger(),
                new CoolingDelayEstimator(),
            );

            const answer = await throttle.askToRun(asrRequirements(), ExecutionMode.Now);

            AdmissionAssertion.assertGranted(answer);
            expect(loader.nbLoadsPerCapability.get('asr-model')).toBe(1);
        });

        it('a device under memory pressure waits without loading the model', async () => {
            const loader = new CountingLoader();
            const logger = makeLogger();
            const signals = new FakeDeviceStateReader(
                new DeviceState(ThermalStatus.Nominal, null, false, false, false, false, 1.0, pressuredMemory()),
            );
            const throttle = new Throttle(
                signals,
                pacePolicyOf(true),
                new ManualClock(),
                new JobResourcePreparer(new ModelCache(loader), async () => false, new ManualClock()),
                logger,
                new CoolingDelayEstimator(),
            );

            const answer = await throttle.askToRun(asrRequirements(), ExecutionMode.Now);

            AdmissionAssertion.assertWaiting(answer);
            expect(AdmissionAssertion.assertWaiting(answer).plan.reason).toBe(WaitReason.MemoryInsufficient);
            expect(logger.debug).toHaveBeenCalledWith(
                '[Throttle] memory insufficient wait',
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
            const throttle = new Throttle(
                signals,
                pacePolicyOf(true),
                clock,
                new JobResourcePreparer(new ModelCache(new UnavailableForAsrLoader()), async () => false, clock),
                makeLogger(),
                new CoolingDelayEstimator(),
            );

            const answer = await throttle.askToRun(asrRequirements(), ExecutionMode.Now);

            AdmissionAssertion.assertWaiting(answer);
            expect(AdmissionAssertion.assertWaiting(answer).plan.reason).toBe(WaitReason.ModelUnavailable);
            expect(pendingDurations(clock)).toEqual([JobResourcePreparer.MEMORY_RETRY_DELAY_MS]);
        });

        it('an unknown memory reading never blocks a load', async () => {
            const loader = new CountingLoader();
            const signals = new FakeDeviceStateReader(
                new DeviceState(ThermalStatus.Nominal, null, false, false, false, false, 1.0, null),
            );
            const throttle = new Throttle(
                signals,
                pacePolicyOf(true),
                new ManualClock(),
                new JobResourcePreparer(new ModelCache(loader), async () => false, new ManualClock()),
                makeLogger(),
                new CoolingDelayEstimator(),
            );

            const answer = await throttle.askToRun(asrRequirements(), ExecutionMode.Now);

            AdmissionAssertion.assertGranted(answer);
            expect(loader.nbLoadsPerCapability.get('asr-model')).toBe(1);
        });

        it('a reserved model is never unloaded before the report, and may be after', async () => {
            const loader = new CountingLoader();
            const signals = new FakeDeviceStateReader(
                new DeviceState(ThermalStatus.Nominal, null, false, false, false, false, 1.0, roomyMemory()),
            );
            const throttle = new Throttle(
                signals,
                pacePolicyOf(true),
                new ManualClock(),
                new JobResourcePreparer(new ModelCache(loader), async () => false, new ManualClock()),
                makeLogger(),
                new CoolingDelayEstimator(),
            );

            const grantedA = await throttle.askToRun(modelARequirements(), ExecutionMode.Now);
            AdmissionAssertion.assertGranted(grantedA);

            // while model-a holds its reservation no other preparer runs:
            // nothing can unload it to make room, a second request fails fast
            await expect(throttle.askToRun(heavyRequirements(), ExecutionMode.Now)).rejects.toThrow(PipelineException);
            expect(loader.nbUnloadsPerCapability.get('model-a')).toBeUndefined();

            // after the report the reserve ends: the pressured demand frees
            // model-a without loading model-b
            signals.setState(new DeviceState(ThermalStatus.Nominal, null, false, false, false, false, 1.0, pressuredMemory()));
            await throttle.reportFinishedJob(StepKey.Vad, new JobResult(1000, true));
            const answerBAgain = await throttle.askToRun(heavyRequirements(), ExecutionMode.Now);
            AdmissionAssertion.assertWaiting(answerBAgain);
            expect(AdmissionAssertion.assertWaiting(answerBAgain).plan.reason).toBe(WaitReason.MemoryInsufficient);
            expect(loader.nbUnloadsPerCapability.get('model-a')).toBe(1);
            expect(loader.nbLoadsPerCapability.get('model-a')).toBe(1);

            // the pressure lifts: model-a loads again (a fresh instance after the pressured eviction)
            signals.setState(new DeviceState(ThermalStatus.Nominal, null, false, false, false, false, 1.0, roomyMemory()));
            const grantedAAgain = await throttle.askToRun(modelARequirements(), ExecutionMode.Now);
            AdmissionAssertion.assertGranted(grantedAAgain);
            expect(loader.nbLoadsPerCapability.get('model-a')).toBe(2);
        });
    });

    describe('the state machine', () => {
        it('charges no second cooldown when a cooling wait already covered the deadline (38 s of cooling over a 15 s pause)', async () => {
            const clock = new ManualClock();
            const signals = new FakeDeviceStateReader(gentleState());
            const throttle = throttleWith(clock, signals);

            // a 30 s Gentle job owes the capped 15 s pause: the deadline sits 15 s ahead
            await throttle.askToRun(noModelRequirements(), ExecutionMode.Background);
            clock.advance(30000);
            await throttle.reportFinishedJob(StepKey.Vad, new JobResult(30000, true));

            // the phone heats up meanwhile: the cooling probes (8 + 12 + 18 s)
            // outlast the pause deadline
            signals.setState(severeState());
            for (const probeMs of [8000, 12000, 18000]) {
                const cooling = await throttle.askToRun(noModelRequirements(), ExecutionMode.Background);
                AdmissionAssertion.assertWaiting(cooling);
                expect(pendingDurations(clock)).toEqual([probeMs]);
                clock.advance(probeMs);
            }

            // cooled: the device already rested through the probes, no pause is left to pay
            signals.setState(gentleState());
            const answer = await throttle.askToRun(noModelRequirements(), ExecutionMode.Background);

            AdmissionAssertion.assertGranted(answer);
            expect(pendingDurations(clock)).toEqual([]);
        });

        it('an idle queue pays no pause: the deadline expired on its own', async () => {
            const clock = new ManualClock();
            const signals = new FakeDeviceStateReader(gentleState());
            const throttle = throttleWith(clock, signals);

            await throttle.askToRun(noModelRequirements(), ExecutionMode.Background);
            await throttle.reportFinishedJob(StepKey.Vad, new JobResult(20000, true));

            // the next job only arrives 50 s later
            clock.advance(50000);
            const answer = await throttle.askToRun(noModelRequirements(), ExecutionMode.Background);

            AdmissionAssertion.assertGranted(answer);
            expect(pendingDurations(clock)).toEqual([]);
        });

        it('the pause follows the post-job device state: a job started cold and ending warm owes the tenth', async () => {
            const clock = new ManualClock();
            const signals = new FakeDeviceStateReader(nominalState());
            const throttle = throttleWith(clock, signals);

            const granted = await throttle.askToRun(noModelRequirements(), ExecutionMode.Background);
            AdmissionAssertion.assertGranted(granted);

            // the job's own effort warmed the phone
            signals.setState(warmState());
            await throttle.reportFinishedJob(StepKey.Vad, new JobResult(10000, true));

            const answer = await throttle.askToRun(noModelRequirements(), ExecutionMode.Background);

            AdmissionAssertion.assertWaiting(answer);
            expect(pendingDurations(clock)).toEqual([1000]);
        });

        it('the pause follows the post-job device state: a job started warm and ending cold owes nothing', async () => {
            const clock = new ManualClock();
            const signals = new FakeDeviceStateReader(warmState());
            const throttle = throttleWith(clock, signals);

            await throttle.askToRun(noModelRequirements(), ExecutionMode.Background);

            // the phone cooled down during the job
            signals.setState(nominalState());
            await throttle.reportFinishedJob(StepKey.Vad, new JobResult(10000, true));

            const answer = await throttle.askToRun(noModelRequirements(), ExecutionMode.Background);

            AdmissionAssertion.assertGranted(answer);
            expect(pendingDurations(clock)).toEqual([]);
        });

        it('a Now demand never waits for the cooldown deadline', async () => {
            const clock = new ManualClock();
            const signals = new FakeDeviceStateReader(gentleState());
            const throttle = throttleWith(clock, signals);

            await throttle.askToRun(noModelRequirements(), ExecutionMode.Background);
            await throttle.reportFinishedJob(StepKey.Vad, new JobResult(20000, true));

            const answer = await throttle.askToRun(noModelRequirements(), ExecutionMode.Now);

            AdmissionAssertion.assertGranted(answer);
            expect(pendingDurations(clock)).toEqual([]);
        });

        it('a preparer that waits leaves no phantom job and publishes no pace', async () => {
            const clock = new ManualClock();
            const activity = new PipelineActivity();
            const signals = new FakeDeviceStateReader(
                new DeviceState(ThermalStatus.Nominal, null, false, false, false, false, 1.0, pressuredMemory()),
            );
            const throttle = throttleWith(clock, signals, new CountingLoader(), activity);

            const waiting = await throttle.askToRun(asrRequirements(), ExecutionMode.Now);

            AdmissionAssertion.assertWaiting(waiting);
            expect(activity.getSnapshot().pace).toBeNull();

            // the pressure lifts: the request is admitted again without any invariant complaint
            signals.setState(nominalState());
            const granted = await throttle.askToRun(asrRequirements(), ExecutionMode.Now);

            AdmissionAssertion.assertGranted(granted);
            expect(activity.getSnapshot().pace).toBe(Pace.Full);
        });

        it('a preparer that fails leaves no phantom job either', async () => {
            const clock = new ManualClock();
            const loader = new FailingOnceLoader();
            const throttle = throttleWith(clock, new FakeDeviceStateReader(nominalState()), loader);

            await expect(throttle.askToRun(asrRequirements(), ExecutionMode.Now)).rejects.toThrow('the model store is unreadable');

            const granted = await throttle.askToRun(asrRequirements(), ExecutionMode.Now);

            AdmissionAssertion.assertGranted(granted);
        });

        it('releaseModels frees a reservation left by an interrupted worker and resets the state', async () => {
            const clock = new ManualClock();
            const loader = new CountingLoader();
            const throttle = throttleWith(clock, new FakeDeviceStateReader(nominalState()), loader);

            await throttle.askToRun(asrRequirements(), ExecutionMode.Now);
            // the worker dies before the report: nothing else may run
            await expect(throttle.askToRun(noModelRequirements(), ExecutionMode.Now)).rejects.toThrow(PipelineException);

            await throttle.releaseModels();

            // the reservation is gone: the model returned its RAM and the throttle is idle again
            expect(loader.nbUnloadsPerCapability.get('asr-model')).toBe(1);
            const granted = await throttle.askToRun(asrRequirements(), ExecutionMode.Now);
            AdmissionAssertion.assertGranted(granted);
            expect(loader.nbLoadsPerCapability.get('asr-model')).toBe(2);
        });

        it('a second request while a job runs fails fast, and so does a report without a job', async () => {
            const clock = new ManualClock();
            const throttle = throttleWith(clock, new FakeDeviceStateReader(nominalState()));

            await expect(throttle.reportFinishedJob(StepKey.Vad, new JobResult(1000, true))).rejects.toThrow(PipelineException);

            await throttle.askToRun(noModelRequirements(), ExecutionMode.Now);
            await expect(throttle.askToRun(noModelRequirements(), ExecutionMode.Now)).rejects.toThrow(PipelineException);
        });

        it('a cooling wait shorter than the pause deadline leaves the remaining pause to pay', async () => {
            const clock = new ManualClock();
            const signals = new FakeDeviceStateReader(gentleState());
            const throttle = throttleWith(clock, signals);

            // a 30 s Gentle job owes the capped 15 s pause
            await throttle.askToRun(noModelRequirements(), ExecutionMode.Background);
            await throttle.reportFinishedJob(StepKey.Vad, new JobResult(30000, true));

            // the phone heats up: the cooling probe lasts 8 s only
            signals.setState(severeState());
            const cooling = await throttle.askToRun(noModelRequirements(), ExecutionMode.Background);
            AdmissionAssertion.assertWaiting(cooling);
            expect(pendingDurations(clock)).toEqual([8000]);
            clock.advance(8000);

            // the thermal gate lifts: the 7 s the probe did not cover are still owed
            signals.setState(gentleState());
            const pause = await throttle.askToRun(noModelRequirements(), ExecutionMode.Background);
            expect(AdmissionAssertion.assertWaiting(pause).plan.reason).toBe(WaitReason.CooldownPause);
            expect(pendingDurations(clock)).toEqual([7000]);
        });

        it('the pass end keeps the pause deadline: a job arriving right after still pays it', async () => {
            const clock = new ManualClock();
            const signals = new FakeDeviceStateReader(gentleState());
            const throttle = throttleWith(clock, signals);

            await throttle.askToRun(noModelRequirements(), ExecutionMode.Background);
            await throttle.reportFinishedJob(StepKey.Vad, new JobResult(20000, true));

            // the queue runs empty and the pass ends; a job arrives 2 s later
            await throttle.releaseModels();
            clock.advance(2000);

            const answer = await throttle.askToRun(noModelRequirements(), ExecutionMode.Background);
            expect(AdmissionAssertion.assertWaiting(answer).plan.reason).toBe(WaitReason.CooldownPause);
            expect(pendingDurations(clock)).toEqual([8000]);
        });

        it('an unreadable post-job device state falls back to the full pause and never leaves the job in flight', async () => {
            const clock = new ManualClock();
            const signals = new FakeDeviceStateReader(nominalState());
            const logger = makeLogger();
            jest.spyOn(signals, 'read').mockResolvedValueOnce(nominalState()).mockRejectedValueOnce(new Error('native sensor read failed'));
            const throttle = new Throttle(
                signals,
                pacePolicyOf(true),
                clock,
                new JobResourcePreparer(new ModelCache(new CountingLoader()), async () => false, clock),
                logger,
                new CoolingDelayEstimator(),
            );

            // a cold Normal job owes nothing; the unreadable post-job state owes the full tenth
            await throttle.askToRun(noModelRequirements(), ExecutionMode.Background);
            await throttle.reportFinishedJob(StepKey.Vad, new JobResult(10000, true));

            expect(logger.warn).toHaveBeenCalledTimes(1);

            const answer = await throttle.askToRun(noModelRequirements(), ExecutionMode.Background);
            expect(AdmissionAssertion.assertWaiting(answer).plan.reason).toBe(WaitReason.CooldownPause);
            expect(pendingDurations(clock)).toEqual([1000]);
        });

        it('a 45 % battery on a warming phone resumes through the cooling probe, never waiting for a charger', async () => {
            const clock = new ManualClock();
            const signals = new FakeDeviceStateReader(batteryStateOf(0.45, ThermalStatus.Severe));
            const throttle = throttleWith(clock, signals);

            // the thermal gate holds on the cooling probe, not on the charger
            const cooling = await throttle.askToRun(noModelRequirements(), ExecutionMode.Background);
            expect(AdmissionAssertion.assertWaiting(cooling).plan.resumeWhen).toBe(ResumeCondition.DeviceCooled);
            expect(pendingDurations(clock)).toEqual([8000]);
            clock.advance(8000);

            // the phone cools to Light: the battery band caps the pace at Gentle, the job runs unplugged
            signals.setState(batteryStateOf(0.45, ThermalStatus.Light));
            const warm = await throttle.askToRun(noModelRequirements(), ExecutionMode.Background);
            AdmissionAssertion.assertGranted(warm);
            await throttle.reportFinishedJob(StepKey.Vad, new JobResult(1000, true));
            clock.advance(1000);

            // back to Nominal, still unplugged: the band grants Gentle instead of holding
            signals.setState(batteryStateOf(0.45, ThermalStatus.Nominal));
            const nominal = await throttle.askToRun(noModelRequirements(), ExecutionMode.Background);
            AdmissionAssertion.assertGranted(nominal);
            expect(pendingDurations(clock)).toEqual([]);
        });
    });

    describe('the power saver waits on its own cause', () => {
        it('a cold recording under power saver never arms the 8 s cooling probe', async () => {
            const clock = new ManualClock();
            const signals = new FakeDeviceStateReader(powerSaverStateOf(ThermalStatus.Nominal, true));
            const throttle = throttleWith(clock, signals);

            const waiting = await throttle.askToRun(noModelRequirements(), ExecutionMode.Background);

            AdmissionAssertion.assertWaiting(waiting);
            expect(AdmissionAssertion.assertWaiting(waiting).plan.reason).toBe(WaitReason.PowerSaverActive);
            expect(AdmissionAssertion.assertWaiting(waiting).plan.resumeWhen).toBe(ResumeCondition.PowerSaverDisabled);
            expect(pendingDurations(clock)).toEqual([30000]);

            // the power saver lingers: the wait stays a 30 s re-check, the probe never grows
            clock.advance(30000);
            await throttle.askToRun(noModelRequirements(), ExecutionMode.Background);
            expect(pendingDurations(clock)).toEqual([30000]);

            // the learned cooling delay was never touched: a real cooling wait still starts at its floor
            clock.advance(30000);
            signals.setState(severeState());
            await throttle.askToRun(noModelRequirements(), ExecutionMode.Background);
            expect(pendingDurations(clock)).toEqual([8000]);
        });

        it('a light idle phone under power saver runs gentle, downgraded from normal', async () => {
            const clock = new ManualClock();
            const signals = new FakeDeviceStateReader(powerSaverStateOf(ThermalStatus.Light, false));
            const throttle = throttleWith(clock, signals);

            const granted = await throttle.askToRun(noModelRequirements(), ExecutionMode.Background);

            AdmissionAssertion.assertGranted(granted);
            expect(pendingDurations(clock)).toEqual([]);
        });
    });

    describe('the cadence logs', () => {
        const throttleWithLoggerOf = (
            clock: ManualClock,
            signals: FakeDeviceStateReader,
            logger: AppLogger,
        ): Throttle =>
            new Throttle(
                signals,
                pacePolicyOf(true),
                clock,
                new JobResourcePreparer(new ModelCache(new CountingLoader()), async () => false, clock),
                logger,
                new CoolingDelayEstimator(),
            );

        it('publishes each asked job with the raw thermal reading and the pace', async () => {
            const clock = new ManualClock();
            const logger = makeLogger();
            const throttle = throttleWithLoggerOf(clock, new FakeDeviceStateReader(nominalState()), logger);

            await throttle.askToRun(noModelRequirements(), ExecutionMode.Background);

            expect(logger.debug).toHaveBeenCalledWith(
                '[Throttle] job asked',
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

        it('logs a regime change at INFO only when the granted thermal or pace actually changes', async () => {
            const clock = new ManualClock();
            const logger = makeLogger();
            const signals = new FakeDeviceStateReader(nominalState());
            const throttle = throttleWithLoggerOf(clock, signals, logger);

            await throttle.askToRun(noModelRequirements(), ExecutionMode.Background);
            await throttle.reportFinishedJob(StepKey.Vad, new JobResult(1000, true));
            await throttle.askToRun(noModelRequirements(), ExecutionMode.Background);

            expect(logger.info).toHaveBeenCalledTimes(1);
            expect(logger.info).toHaveBeenCalledWith(
                '[Throttle] regime changed',
                expect.objectContaining({
                    fromThermal: null,
                    toThermal: ThermalStatus.Nominal,
                    fromPace: null,
                    toPace: Pace.Normal,
                    availableRamMb: 8000,
                    isThermalHeadroomMeasured: false,
                }),
            );

            await throttle.reportFinishedJob(StepKey.Vad, new JobResult(1000, true));
            signals.setState(batteryStateOf(1.0, ThermalStatus.Moderate));
            await throttle.askToRun(noModelRequirements(), ExecutionMode.Background);

            expect(logger.info).toHaveBeenCalledTimes(2);
            expect(logger.info).toHaveBeenLastCalledWith(
                '[Throttle] regime changed',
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
            const throttle = throttleWithLoggerOf(clock, new FakeDeviceStateReader(nominalState()), logger);

            await throttle.askToRun(noModelRequirements(), ExecutionMode.Background);
            await throttle.reportFinishedJob(StepKey.Vad, new JobResult(10000, true));

            expect(logger.debug).toHaveBeenCalledWith(
                '[Throttle] finished job reported',
                expect.objectContaining({ step: StepKey.Vad, pace: Pace.Normal, durationMs: 10000, pauseMs: 0 }),
            );
        });

        it('logs each cooling probe with the delay slept and the learned next one', async () => {
            const clock = new ManualClock();
            const logger = makeLogger();
            const signals = new FakeDeviceStateReader(severeState());
            const throttle = throttleWithLoggerOf(clock, signals, logger);

            const firstWait = await throttle.askToRun(noModelRequirements(), ExecutionMode.Background);
            clock.advance(8000);
            await AdmissionAssertion.assertWaiting(firstWait).plan.until;
            await throttle.askToRun(noModelRequirements(), ExecutionMode.Background);

            expect(logger.debug).toHaveBeenCalledWith(
                '[Throttle] cooling probe',
                expect.objectContaining({
                    wokenBy: CoolingWakeSource.ProbeTimeout,
                    sleptDelayMs: 8000,
                    isStillStrained: true,
                    nextDelayMs: 12000,
                }),
            );
        });
    });

    describe('the compute target', () => {
        it('the accelerator is taken when the step declares it possible and it is available', async () => {
            const signals = new FakeDeviceStateReader(nominalState());
            const throttle = new Throttle(
                signals,
                pacePolicyOf(true),
                new ManualClock(),
                new JobResourcePreparer(new ModelCache(new CountingLoader()), async () => true, new ManualClock()),
                makeLogger(),
                new CoolingDelayEstimator(),
            );

            const answer = await throttle.askToRun(new StepRequirements({ capabilities: [], estimatedRamBytes: 0, canUseAccelerator: true }), ExecutionMode.Now);

            AdmissionAssertion.assertGranted(answer);
            expect(AdmissionAssertion.assertGranted(answer).target.backend).toBe(ExecutionBackend.Accelerator);
        });

        it('an accelerator demand with no available accelerator still grants on cpu', async () => {
            const signals = new FakeDeviceStateReader(nominalState());
            const throttle = new Throttle(
                signals,
                pacePolicyOf(true),
                new ManualClock(),
                new JobResourcePreparer(new ModelCache(new CountingLoader()), async () => false, new ManualClock()),
                makeLogger(),
                new CoolingDelayEstimator(),
            );

            const answer = await throttle.askToRun(new StepRequirements({ capabilities: [], estimatedRamBytes: 0, canUseAccelerator: true }), ExecutionMode.Now);

            AdmissionAssertion.assertGranted(answer);
            expect(AdmissionAssertion.assertGranted(answer).target.backend).toBe(ExecutionBackend.Cpu);
        });

        it('a step without the accelerator possibility never reaches the probe', async () => {
            const signals = new FakeDeviceStateReader(nominalState());
            const probe = jest.fn(async () => true);
            const throttle = new Throttle(
                signals,
                pacePolicyOf(true),
                new ManualClock(),
                new JobResourcePreparer(new ModelCache(new CountingLoader()), probe, new ManualClock()),
                makeLogger(),
                new CoolingDelayEstimator(),
            );

            const answer = await throttle.askToRun(new StepRequirements({ capabilities: [], estimatedRamBytes: 0, canUseAccelerator: false }), ExecutionMode.Now);

            AdmissionAssertion.assertGranted(answer);
            expect(AdmissionAssertion.assertGranted(answer).target.backend).toBe(ExecutionBackend.Cpu);
            expect(probe).not.toHaveBeenCalled();
        });

        it('the target always carries the only allowed thread count', async () => {
            const signals = new FakeDeviceStateReader(nominalState());
            const throttle = new Throttle(
                signals,
                pacePolicyOf(true),
                new ManualClock(),
                new JobResourcePreparer(new ModelCache(new CountingLoader()), async () => true, new ManualClock()),
                makeLogger(),
                new CoolingDelayEstimator(),
            );

            const answer = await throttle.askToRun(new StepRequirements({ capabilities: [], estimatedRamBytes: 0, canUseAccelerator: true }), ExecutionMode.Now);

            expect(AdmissionAssertion.assertGranted(answer).target.threads).toBe('default');
        });
    });
});
