/**
 * The compute budget guichet (docs/plan-compute-budget.md § 2 and § 5): the
 * duty-cycle pause surfaces as a answer answer at the next request, a
 * memory-pressured reading waits without loading the model (a tight but
 * quiet device loads), the accelerator is only taken when possible AND
 * available, threads stay 'default', and a reserved model is never unloaded
 * before the report. One manual clock, one counting loader: no real model,
 * no real time.
 */

import type { AppLogger } from '@/Core/AppLogger';
import { ModelUnavailableException } from '@/Exception';
import { ExecutionMode } from '@/Entity/ExecutionMode';
import { StepKey } from '@/Entity/StepKey';
import { ComputeBudget } from '@/Pipeline/ComputeBudget/ComputeBudget';
import { JobReport } from '@/Pipeline/ComputeBudget/Data/JobReport';
import { ModelCache, type ModelLoader } from '@/Pipeline/ModelLoading/ModelCache';
import { JobPreparation } from '@/Pipeline/ComputeBudget/JobPreparation';
import { WaitReason, RefusedReason } from '@/Pipeline/ComputeBudget/Data/BudgetAnswer';
import { ExecutionBackend } from '@/Pipeline/ComputeBudget/Data/ComputeTarget';
import { StepNeeds } from '@/Pipeline/ComputeBudget/Data/StepNeeds';
import { PaceRules } from '@/Pipeline/ComputeBudget/PaceRules';
import { PaceSettings } from '@/Pipeline/ComputeBudget/Data/PaceSettings';
import { CooldownPause } from '@/Pipeline/ComputeBudget/CooldownPause';
import { ThermalAndPowerSaverSlowdown } from '@/Pipeline/ComputeBudget/ThermalAndPowerSaverSlowdown';
import { ThermalStatus } from '@/Pipeline/DeviceState/ThermalStatus';
import { DeviceState } from '@/Pipeline/DeviceState/DeviceState';
import { ManualClock, FakeDeviceStateReader, memoryOf, nominalState, pressuredMemory, roomyMemory } from './ComputeBudgetTestHarness';

const makeLogger = (): AppLogger => ({ debug: jest.fn(), error: jest.fn(), info: jest.fn(), warn: jest.fn() } as unknown as AppLogger);

const pendingDurations = (clock: ManualClock): readonly number[] =>
    clock.getPendingSleeps().map((sleep) => sleep.durationMs);

const noModelNeeds = (): StepNeeds => new StepNeeds({ capabilities: [], estimatedRamBytes: 0, canUseAccelerator: false });
const asrNeeds = (): StepNeeds => new StepNeeds({ capabilities: ['asr-model'], estimatedRamBytes: 2_000_000_000, canUseAccelerator: false });
const heavyRequirements = (): StepNeeds => new StepNeeds({ capabilities: ['model-b'], estimatedRamBytes: 2_500_000_000, canUseAccelerator: false });

class CountingLoader implements ModelLoader {
    public readonly nbLoadsPerCapability = new Map<string, number>();

    public async load(capability: string): Promise<unknown> {
        this.nbLoadsPerCapability.set(capability, (this.nbLoadsPerCapability.get(capability) ?? 0) + 1);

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

const paceRulesOf = (isGentleDuringRecordingEnabled: boolean): PaceRules =>
    new PaceRules(preferencesOf(isGentleDuringRecordingEnabled), new CooldownPause(), new ThermalAndPowerSaverSlowdown());

const gentleState = (): DeviceState => {
    return new DeviceState(ThermalStatus.Light, null, false, false, false, 1.0, roomyMemory());
};

describe('ComputeBudget', () => {
    describe('the duty-cycle pause', () => {
        it('a Gentle 20 s job waits 20 s before the next request (the required manual-clock test)', async () => {
            const clock = new ManualClock();
            const signals = new FakeDeviceStateReader(gentleState());
            const budget = new ComputeBudget(
                signals,
                paceRulesOf(true),
                clock,
                new JobPreparation(new ModelCache(new CountingLoader()), async () => false, clock, ComputeBudget.MEMORY_RETRY_DELAY_MS),
                makeLogger(),
            );

            const granted = await budget.askToRun(noModelNeeds(), ExecutionMode.Background);
            expect(granted.isGranted()).toBe(true);
            await budget.reportFinishedJob(StepKey.Vad, new JobReport(20000, true));

            const answer = await budget.askToRun(noModelNeeds(), ExecutionMode.Background);

            expect(answer.isWaiting()).toBe(true);
            expect(answer.reason).toBe(WaitReason.CooldownPause);
            expect(pendingDurations(clock)).toEqual([20000]);
        });

        it('the pause is capped at 30 s', async () => {
            const clock = new ManualClock();
            const signals = new FakeDeviceStateReader(gentleState());
            const budget = new ComputeBudget(
                signals,
                paceRulesOf(true),
                clock,
                new JobPreparation(new ModelCache(new CountingLoader()), async () => false, clock, ComputeBudget.MEMORY_RETRY_DELAY_MS),
                makeLogger(),
            );

            await budget.askToRun(noModelNeeds(), ExecutionMode.Background);
            await budget.reportFinishedJob(StepKey.Vad, new JobReport(60000, true));

            const answer = await budget.askToRun(noModelNeeds(), ExecutionMode.Background);

            expect(answer.isWaiting()).toBe(true);
            expect(pendingDurations(clock)).toEqual([CooldownPause.MAX_PAUSE_MS]);
        });

        it('a job in the Normal regime waits 10 % of its duration before the next request', async () => {
            const clock = new ManualClock();
            const signals = new FakeDeviceStateReader(nominalState());
            const budget = new ComputeBudget(
                signals,
                paceRulesOf(true),
                clock,
                new JobPreparation(new ModelCache(new CountingLoader()), async () => false, clock, ComputeBudget.MEMORY_RETRY_DELAY_MS),
                makeLogger(),
            );

            await budget.askToRun(noModelNeeds(), ExecutionMode.Background);
            await budget.reportFinishedJob(StepKey.Vad, new JobReport(10000, true));

            const answer = await budget.askToRun(noModelNeeds(), ExecutionMode.Background);

            expect(answer.isWaiting()).toBe(true);
            expect(pendingDurations(clock)).toEqual([1000]);
        });

        it('the now budget never waits for a pause', async () => {
            const clock = new ManualClock();
            const signals = new FakeDeviceStateReader(nominalState());
            const budget = new ComputeBudget(
                signals,
                paceRulesOf(true),
                new ManualClock(),
                new JobPreparation(new ModelCache(new CountingLoader()), async () => false, clock, ComputeBudget.MEMORY_RETRY_DELAY_MS),
                makeLogger(),
            );

            const granted = await budget.askToRun(noModelNeeds(), ExecutionMode.Now);
            await budget.reportFinishedJob(StepKey.Vad, new JobReport(20000, true));

            const next = await budget.askToRun(noModelNeeds(), ExecutionMode.Now);

            expect(granted.isGranted()).toBe(true);
            expect(next.isGranted()).toBe(true);
            expect(pendingDurations(clock)).toEqual([]);
        });
    });

    describe('the battery rules', () => {
        it('a duty battery under the low level waits on the charger with the battery reason', async () => {
            const signals = new FakeDeviceStateReader(
                new DeviceState(ThermalStatus.Nominal, null, false, false, false, 0.1, roomyMemory()),
            );
            const budget = new ComputeBudget(
                signals,
                paceRulesOf(true),
                new ManualClock(),
                new JobPreparation(new ModelCache(new CountingLoader()), async () => false, new ManualClock(), ComputeBudget.MEMORY_RETRY_DELAY_MS),
                makeLogger(),
            );

            const answer = await budget.askToRun(noModelNeeds(), ExecutionMode.Background);

            expect(answer.isWaiting()).toBe(true);
            expect(answer.reason).toBe(WaitReason.BatteryLow);
        });

        it('the now budget waits on the charger below the critical battery level', async () => {
            const signals = new FakeDeviceStateReader(
                new DeviceState(ThermalStatus.Nominal, null, false, false, false, 0.05, roomyMemory()),
            );
            const budget = new ComputeBudget(
                signals,
                paceRulesOf(true),
                new ManualClock(),
                new JobPreparation(new ModelCache(new CountingLoader()), async () => false, new ManualClock(), ComputeBudget.MEMORY_RETRY_DELAY_MS),
                makeLogger(),
            );

            const answer = await budget.askToRun(noModelNeeds(), ExecutionMode.Now);

            expect(answer.isWaiting()).toBe(true);
            expect(answer.reason).toBe(WaitReason.BatteryLow);
        });

        it('the now budget ignores the battery level while charging', async () => {
            const signals = new FakeDeviceStateReader(
                new DeviceState(ThermalStatus.Nominal, null, false, true, false, 0.05, roomyMemory()),
            );
            const budget = new ComputeBudget(
                signals,
                paceRulesOf(true),
                new ManualClock(),
                new JobPreparation(new ModelCache(new CountingLoader()), async () => false, new ManualClock(), ComputeBudget.MEMORY_RETRY_DELAY_MS),
                makeLogger(),
            );

            const answer = await budget.askToRun(noModelNeeds(), ExecutionMode.Now);

            expect(answer.isGranted()).toBe(true);
        });

        it('the now budget never adjusts on an unknown battery level', async () => {
            const signals = new FakeDeviceStateReader(
                new DeviceState(ThermalStatus.Nominal, null, false, false, false, null, roomyMemory()),
            );
            const budget = new ComputeBudget(
                signals,
                paceRulesOf(true),
                new ManualClock(),
                new JobPreparation(new ModelCache(new CountingLoader()), async () => false, new ManualClock(), ComputeBudget.MEMORY_RETRY_DELAY_MS),
                makeLogger(),
            );

            const answer = await budget.askToRun(noModelNeeds(), ExecutionMode.Now);

            expect(answer.isGranted()).toBe(true);
        });
    });

    describe('the execution mode rules', () => {
        it('an OnCharge item on battery waits without loading its model', async () => {
            const loader = new CountingLoader();
            const clock = new ManualClock();
            const signals = new FakeDeviceStateReader(nominalState());
            const budget = new ComputeBudget(
                signals,
                paceRulesOf(true),
                clock,
                new JobPreparation(new ModelCache(loader), async () => false, clock, ComputeBudget.MEMORY_RETRY_DELAY_MS),
                makeLogger(),
            );

            const answer = await budget.askToRun(asrNeeds(), ExecutionMode.OnCharge);

            expect(answer.isWaiting()).toBe(true);
            expect(answer.reason).toBe(WaitReason.ChargingRequired);
            expect(loader.nbLoadsPerCapability.size).toBe(0);
            signals.plug();
            await answer.getRetryAfter();
            expect(pendingDurations(clock)).toEqual([]);
        });

        it('an OnCharge item runs once the phone is plugged', async () => {
            const signals = new FakeDeviceStateReader(nominalState());
            const budget = new ComputeBudget(
                signals,
                paceRulesOf(true),
                new ManualClock(),
                new JobPreparation(new ModelCache(new CountingLoader()), async () => false, new ManualClock(), ComputeBudget.MEMORY_RETRY_DELAY_MS),
                makeLogger(),
            );

            const answer = await budget.askToRun(asrNeeds(), ExecutionMode.OnCharge);
            expect(answer.isWaiting()).toBe(true);
            signals.plug();

            const granted = await budget.askToRun(asrNeeds(), ExecutionMode.OnCharge);

            expect(granted.isGranted()).toBe(true);
        });

        it('the QueueItem mode decides, not the needs: the same needs wait on OnCharge and run on Background', async () => {
            const signals = new FakeDeviceStateReader(nominalState());
            const budget = new ComputeBudget(
                signals,
                paceRulesOf(true),
                new ManualClock(),
                new JobPreparation(new ModelCache(new CountingLoader()), async () => false, new ManualClock(), ComputeBudget.MEMORY_RETRY_DELAY_MS),
                makeLogger(),
            );

            const answer = await budget.askToRun(asrNeeds(), ExecutionMode.OnCharge);
            expect(answer.isWaiting()).toBe(true);
            expect(answer.reason).toBe(WaitReason.ChargingRequired);

            const granted = await budget.askToRun(asrNeeds(), ExecutionMode.Background);

            expect(granted.isGranted()).toBe(true);
        });

        it('a Background item ignores the charging state', async () => {
            const signals = new FakeDeviceStateReader(nominalState());
            const budget = new ComputeBudget(
                signals,
                paceRulesOf(true),
                new ManualClock(),
                new JobPreparation(new ModelCache(new CountingLoader()), async () => false, new ManualClock(), ComputeBudget.MEMORY_RETRY_DELAY_MS),
                makeLogger(),
            );

            const answer = await budget.askToRun(noModelNeeds(), ExecutionMode.Background);

            expect(answer.isGranted()).toBe(true);
        });

        it('a Live item outside a recording waits until the next session', async () => {
            const clock = new ManualClock();
            const signals = new FakeDeviceStateReader(nominalState());
            const budget = new ComputeBudget(
                signals,
                paceRulesOf(true),
                clock,
                new JobPreparation(new ModelCache(new CountingLoader()), async () => false, clock, ComputeBudget.MEMORY_RETRY_DELAY_MS),
                makeLogger(),
            );

            const answer = await budget.askToRun(asrNeeds(), ExecutionMode.Live);

            expect(answer.isWaiting()).toBe(true);
            expect(answer.reason).toBe(WaitReason.WaitingForRecording);
            expect(pendingDurations(clock)).toEqual([30000]);
        });

        it('a Live item inside a recording runs', async () => {
            const signals = new FakeDeviceStateReader(
                new DeviceState(ThermalStatus.Nominal, null, true, false, false, 1.0, roomyMemory()),
            );
            const budget = new ComputeBudget(
                signals,
                paceRulesOf(true),
                new ManualClock(),
                new JobPreparation(new ModelCache(new CountingLoader()), async () => false, new ManualClock(), ComputeBudget.MEMORY_RETRY_DELAY_MS),
                makeLogger(),
            );

            const answer = await budget.askToRun(asrNeeds(), ExecutionMode.Live);

            expect(answer.isGranted()).toBe(true);
        });
    });

    describe('the now rules', () => {
        it('the now budget waits on cooling past a Severe-or-worse state', async () => {
            const signals = new FakeDeviceStateReader(
                new DeviceState(ThermalStatus.Severe, null, false, false, false, 1.0, roomyMemory()),
            );
            const budget = new ComputeBudget(
                signals,
                paceRulesOf(true),
                new ManualClock(),
                new JobPreparation(new ModelCache(new CountingLoader()), async () => false, new ManualClock(), ComputeBudget.MEMORY_RETRY_DELAY_MS),
                makeLogger(),
            );

            const answer = await budget.askToRun(noModelNeeds(), ExecutionMode.Now);

            expect(answer.isWaiting()).toBe(true);
            expect(answer.reason).toBe(WaitReason.ThermalSevereOrWorse);
        });

        it('the now budget refuses while a recording is in progress', async () => {
            const signals = new FakeDeviceStateReader(
                new DeviceState(ThermalStatus.Nominal, null, true, false, false, 1.0, roomyMemory()),
            );
            const budget = new ComputeBudget(
                signals,
                paceRulesOf(true),
                new ManualClock(),
                new JobPreparation(new ModelCache(new CountingLoader()), async () => false, new ManualClock(), ComputeBudget.MEMORY_RETRY_DELAY_MS),
                makeLogger(),
            );

            const answer = await budget.askToRun(noModelNeeds(), ExecutionMode.Now);

            expect(answer.isRefused()).toBe(true);
            expect(answer.reason).toBe(RefusedReason.RecordingInProgress);
        });
    });

    describe('the model and memory checks', () => {
        it('a missing model loads once and stays loaded across requests', async () => {
            const loader = new CountingLoader();
            const signals = new FakeDeviceStateReader(nominalState());
            const budget = new ComputeBudget(
                signals,
                paceRulesOf(true),
                new ManualClock(),
                new JobPreparation(new ModelCache(loader), async () => false, new ManualClock(), ComputeBudget.MEMORY_RETRY_DELAY_MS),
                makeLogger(),
            );

            const granted = await budget.askToRun(asrNeeds(), ExecutionMode.Now);
            const models = granted.getModels();
            const regranted = await budget.askToRun(asrNeeds(), ExecutionMode.Now);

            expect(granted.isGranted()).toBe(true);
            expect(loader.nbLoadsPerCapability.get('asr-model')).toBe(1);
            expect(models.get<{ capability: string }>('asr-model').capability).toBe('asr-model');
            expect(regranted.isGranted()).toBe(true);
            expect(loader.nbLoadsPerCapability.get('asr-model')).toBe(1);
        });

        it('a memory-tight but pressure-free reading loads the model', async () => {
            const loader = new CountingLoader();
            const signals = new FakeDeviceStateReader(
                new DeviceState(ThermalStatus.Nominal, null, false, false, false, 1.0, memoryOf(1_000_000_000)),
            );
            const budget = new ComputeBudget(
                signals,
                paceRulesOf(true),
                new ManualClock(),
                new JobPreparation(new ModelCache(loader), async () => false, new ManualClock(), ComputeBudget.MEMORY_RETRY_DELAY_MS),
                makeLogger(),
            );

            const answer = await budget.askToRun(asrNeeds(), ExecutionMode.Now);

            expect(answer.isGranted()).toBe(true);
            expect(loader.nbLoadsPerCapability.get('asr-model')).toBe(1);
        });

        it('a device under memory pressure waits without loading the model', async () => {
            const loader = new CountingLoader();
            const signals = new FakeDeviceStateReader(
                new DeviceState(ThermalStatus.Nominal, null, false, false, false, 1.0, pressuredMemory()),
            );
            const budget = new ComputeBudget(
                signals,
                paceRulesOf(true),
                new ManualClock(),
                new JobPreparation(new ModelCache(loader), async () => false, new ManualClock(), ComputeBudget.MEMORY_RETRY_DELAY_MS),
                makeLogger(),
            );

            const answer = await budget.askToRun(asrNeeds(), ExecutionMode.Now);

            expect(answer.isWaiting()).toBe(true);
            expect(answer.reason).toBe(WaitReason.MemoryInsufficient);
            expect(loader.nbLoadsPerCapability.has('asr-model')).toBe(false);
        });

        it('a model the loader reports unavailable waits with the retry delay', async () => {
            const clock = new ManualClock();
            const signals = new FakeDeviceStateReader(nominalState());
            const budget = new ComputeBudget(
                signals,
                paceRulesOf(true),
                clock,
                new JobPreparation(new ModelCache(new UnavailableForAsrLoader()), async () => false, clock, ComputeBudget.MEMORY_RETRY_DELAY_MS),
                makeLogger(),
            );

            const answer = await budget.askToRun(asrNeeds(), ExecutionMode.Now);

            expect(answer.isWaiting()).toBe(true);
            expect(answer.reason).toBe(WaitReason.ModelUnavailable);
            expect(pendingDurations(clock)).toEqual([ComputeBudget.MEMORY_RETRY_DELAY_MS]);
        });

        it('an unknown memory reading never blocks a load', async () => {
            const loader = new CountingLoader();
            const signals = new FakeDeviceStateReader(
                new DeviceState(ThermalStatus.Nominal, null, false, false, false, 1.0, null),
            );
            const budget = new ComputeBudget(
                signals,
                paceRulesOf(true),
                new ManualClock(),
                new JobPreparation(new ModelCache(loader), async () => false, new ManualClock(), ComputeBudget.MEMORY_RETRY_DELAY_MS),
                makeLogger(),
            );

            const answer = await budget.askToRun(asrNeeds(), ExecutionMode.Now);

            expect(answer.isGranted()).toBe(true);
            expect(loader.nbLoadsPerCapability.get('asr-model')).toBe(1);
        });

        it('a reserved model is never unloaded before the report, and may be after', async () => {
            const loader = new CountingLoader();
            const signals = new FakeDeviceStateReader(
                new DeviceState(ThermalStatus.Nominal, null, false, false, false, 1.0, roomyMemory()),
            );
            const budget = new ComputeBudget(
                signals,
                paceRulesOf(true),
                new ManualClock(),
                new JobPreparation(new ModelCache(loader), async () => false, new ManualClock(), ComputeBudget.MEMORY_RETRY_DELAY_MS),
                makeLogger(),
            );

            const grantedA = await budget.askToRun(new StepNeeds({ capabilities: ['model-a'], estimatedRamBytes: 2_000_000_000, canUseAccelerator: false }), ExecutionMode.Now);
            expect(grantedA.isGranted()).toBe(true);

            // SAFETY: the device falls under pressure while model-a holds its
            // reservation: the wait must not unload it to make room
            signals.setState(new DeviceState(ThermalStatus.Nominal, null, false, false, false, 1.0, pressuredMemory()));
            const answerB = await budget.askToRun(heavyRequirements(), ExecutionMode.Now);
            expect(answerB.isWaiting()).toBe(true);
            expect(answerB.reason).toBe(WaitReason.MemoryInsufficient);
            expect(loader.nbLoadsPerCapability.get('model-a')).toBe(1);

            // the reserve keeps model-a loaded: it re-grants without reloading
            const reGrantedA = await budget.askToRun(new StepNeeds({ capabilities: ['model-a'], estimatedRamBytes: 2_000_000_000, canUseAccelerator: false }), ExecutionMode.Now);
            expect(reGrantedA.isGranted()).toBe(true);
            expect(loader.nbLoadsPerCapability.get('model-a')).toBe(1);

            // after the report the reserve ends: the next pressured demand frees model-a without loading model-b
            await budget.reportFinishedJob(StepKey.Vad, new JobReport(1000, true));
            const answerBAgain = await budget.askToRun(heavyRequirements(), ExecutionMode.Now);
            expect(answerBAgain.isWaiting()).toBe(true);
            expect(loader.nbLoadsPerCapability.get('model-a')).toBe(1);

            // the pressure lifts: model-a loads again (a fresh instance after the pressured eviction)
            signals.setState(new DeviceState(ThermalStatus.Nominal, null, false, false, false, 1.0, roomyMemory()));
            const grantedAAgain = await budget.askToRun(new StepNeeds({ capabilities: ['model-a'], estimatedRamBytes: 2_000_000_000, canUseAccelerator: false }), ExecutionMode.Now);
            expect(grantedAAgain.isGranted()).toBe(true);
            expect(loader.nbLoadsPerCapability.get('model-a')).toBe(2);
        });
    });

    describe('the compute target', () => {
        it('the accelerator is taken when the step declares it possible and it is available', async () => {
            const signals = new FakeDeviceStateReader(nominalState());
            const budget = new ComputeBudget(
                signals,
                paceRulesOf(true),
                new ManualClock(),
                new JobPreparation(new ModelCache(new CountingLoader()), async () => true, new ManualClock(), ComputeBudget.MEMORY_RETRY_DELAY_MS),
                makeLogger(),
            );

            const answer = await budget.askToRun(new StepNeeds({ capabilities: [], estimatedRamBytes: 0, canUseAccelerator: true }), ExecutionMode.Now);

            expect(answer.isGranted()).toBe(true);
            expect(answer.getTarget().backend).toBe(ExecutionBackend.Accelerator);
        });

        it('an accelerator demand with no available accelerator still grants on cpu', async () => {
            const signals = new FakeDeviceStateReader(nominalState());
            const budget = new ComputeBudget(
                signals,
                paceRulesOf(true),
                new ManualClock(),
                new JobPreparation(new ModelCache(new CountingLoader()), async () => false, new ManualClock(), ComputeBudget.MEMORY_RETRY_DELAY_MS),
                makeLogger(),
            );

            const answer = await budget.askToRun(new StepNeeds({ capabilities: [], estimatedRamBytes: 0, canUseAccelerator: true }), ExecutionMode.Now);

            expect(answer.isGranted()).toBe(true);
            expect(answer.getTarget().backend).toBe(ExecutionBackend.Cpu);
        });

        it('a step without the accelerator possibility never reaches the probe', async () => {
            const signals = new FakeDeviceStateReader(nominalState());
            const probe = jest.fn(async () => true);
            const budget = new ComputeBudget(
                signals,
                paceRulesOf(true),
                new ManualClock(),
                new JobPreparation(new ModelCache(new CountingLoader()), probe, new ManualClock(), ComputeBudget.MEMORY_RETRY_DELAY_MS),
                makeLogger(),
            );

            const answer = await budget.askToRun(new StepNeeds({ capabilities: [], estimatedRamBytes: 0, canUseAccelerator: false }), ExecutionMode.Now);

            expect(answer.isGranted()).toBe(true);
            expect(answer.getTarget().backend).toBe(ExecutionBackend.Cpu);
            expect(probe).not.toHaveBeenCalled();
        });

        it('the target always carries the only allowed thread count', async () => {
            const signals = new FakeDeviceStateReader(nominalState());
            const budget = new ComputeBudget(
                signals,
                paceRulesOf(true),
                new ManualClock(),
                new JobPreparation(new ModelCache(new CountingLoader()), async () => true, new ManualClock(), ComputeBudget.MEMORY_RETRY_DELAY_MS),
                makeLogger(),
            );

            const answer = await budget.askToRun(new StepNeeds({ capabilities: [], estimatedRamBytes: 0, canUseAccelerator: true }), ExecutionMode.Now);

            expect(answer.getTarget().threads).toBe('default');
        });
    });
});
