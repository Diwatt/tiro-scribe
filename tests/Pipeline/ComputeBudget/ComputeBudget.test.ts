/**
 * The compute budget guichet (docs/plan-compute-budget.md § 2 and § 5): the
 * duty-cycle pause surfaces as a deferred answer at the next request, a
 * memory-short reading defers without loading the model, the accelerator is
 * only taken when possible AND available, threads stay 'default', and a
 * borrowed model is never evicted before the report. One fake clock, one
 * counting loader: no real model, no real time.
 */

import type { AppLogger } from '@/Core/AppLogger';
import { StepKey } from '@/Entity/StepKey';
import type { ComputeBudget } from '@/Pipeline/ComputeBudget/ComputeBudget';
import { ComputeBudgetReport } from '@/Pipeline/ComputeBudget/ComputeBudget';
import { DosedComputeBudget } from '@/Pipeline/ComputeBudget/DosedComputeBudget';
import { NowComputeBudget } from '@/Pipeline/ComputeBudget/NowComputeBudget';
import { LoadedModelStore, type ModelLoader } from '@/Pipeline/ComputeBudget/LoadedModelStore';
import { DeferredReason, RefusedReason } from '@/Pipeline/ComputeBudget/BudgetAnswer';
import { ExecutionBackend } from '@/Pipeline/ComputeBudget/ComputeTarget';
import { UnitNeeds } from '@/Pipeline/ComputeBudget/UnitNeeds';
import { BudgetPolicy } from '@/Pipeline/ComputeBudget/BudgetPolicy';
import type { BudgetPreferences } from '@/Pipeline/ComputeBudget/BudgetPreferences';
import { ThermalStatus } from '@/Pipeline/ComputeBudget/ThermalStatus';
import { DeviceSignalSnapshot } from '@/Pipeline/ComputeBudget/DeviceSignalSnapshot';
import { FakeBudgetClock, FakeDeviceSignals, memoryOf, nominalSnapshot, roomyMemory } from './ComputeBudgetTestHarness';

const makeLogger = (): AppLogger => ({ debug: jest.fn(), error: jest.fn(), info: jest.fn(), warn: jest.fn() } as unknown as AppLogger);

const noModelNeeds = (): UnitNeeds => UnitNeeds.create(null, 0, false);
const asrNeeds = (): UnitNeeds => UnitNeeds.create('asr-model', 2_000_000_000, false);
const heavyNeeds = (): UnitNeeds => UnitNeeds.create('model-b', 2_500_000_000, false);

class CountingLoader implements ModelLoader {
    public readonly nbLoadsPerModel = new Map<string, number>();

    public async load(modelId: string): Promise<unknown> {
        this.nbLoadsPerModel.set(modelId, (this.nbLoadsPerModel.get(modelId) ?? 0) + 1);

        return { modelId };
    }

    public async unload(): Promise<void> {}
}

const preferencesOf = (isGentleDuringRecordingEnabled: boolean): BudgetPreferences => ({
    isGentleDuringRecordingEnabled: () => isGentleDuringRecordingEnabled,
});

const gentleSnapshot = (): DeviceSignalSnapshot => {
    return DeviceSignalSnapshot.create(ThermalStatus.Light, null, false, true, false, roomyMemory());
};

describe('ComputeBudget', () => {
    describe('the duty-cycle pause', () => {
        it('a Gentle 20 s unit defers the next request by 20 s (the required fake-clock test)', async () => {
            const clock = new FakeBudgetClock();
            const signals = new FakeDeviceSignals(gentleSnapshot());
            const budget = new DosedComputeBudget(
                signals,
                new BudgetPolicy(preferencesOf(true)),
                clock,
                new LoadedModelStore(new CountingLoader()),
                async () => false,
                makeLogger(),
            );

            const granted = await budget.request(noModelNeeds());
            expect(granted.isGranted()).toBe(true);
            await budget.report(StepKey.Vad, ComputeBudgetReport.create(20000, true));

            const deferred = await budget.request(noModelNeeds());

            expect(deferred.isDeferred()).toBe(true);
            expect(deferred.reason).toBe(DeferredReason.DutyCyclePause);
            await deferred.getUntil();
            expect(clock.pauses).toEqual([20000]);
        });

        it('the pause is capped at 30 s', async () => {
            const clock = new FakeBudgetClock();
            const signals = new FakeDeviceSignals(gentleSnapshot());
            const budget = new DosedComputeBudget(
                signals,
                new BudgetPolicy(preferencesOf(true)),
                clock,
                new LoadedModelStore(new CountingLoader()),
                async () => false,
                makeLogger(),
            );

            await budget.request(noModelNeeds());
            await budget.report(StepKey.Vad, ComputeBudgetReport.create(60000, true));

            const deferred = await budget.request(noModelNeeds());

            expect(deferred.isDeferred()).toBe(true);
            await deferred.getUntil();
            expect(clock.pauses).toEqual([BudgetPolicy.MAX_PAUSE_MS]);
        });

        it('a unit in the Normal regime defers the next request by 10 % of its duration', async () => {
            const clock = new FakeBudgetClock();
            const signals = new FakeDeviceSignals(nominalSnapshot());
            const budget = new DosedComputeBudget(
                signals,
                new BudgetPolicy(preferencesOf(true)),
                clock,
                new LoadedModelStore(new CountingLoader()),
                async () => false,
                makeLogger(),
            );

            await budget.request(noModelNeeds());
            await budget.report(StepKey.Vad, ComputeBudgetReport.create(10000, true));

            const deferred = await budget.request(noModelNeeds());

            expect(deferred.isDeferred()).toBe(true);
            await deferred.getUntil();
            expect(clock.pauses).toEqual([1000]);
        });

        it('the now budget never defers for a pause', async () => {
            const clock = new FakeBudgetClock();
            const signals = new FakeDeviceSignals(nominalSnapshot());
            const budget = new NowComputeBudget(signals, clock, new LoadedModelStore(new CountingLoader()), async () => false, makeLogger());

            const granted = await budget.request(noModelNeeds());
            await budget.report(StepKey.Vad, ComputeBudgetReport.create(20000, true));

            const next = await budget.request(noModelNeeds());

            expect(granted.isGranted()).toBe(true);
            expect(next.isGranted()).toBe(true);
            expect(clock.pauses).toEqual([]);
        });
    });

    describe('the dosed refusals', () => {
        it('a Severe-or-worse snapshot refuses the request', async () => {
            const signals = new FakeDeviceSignals(
                DeviceSignalSnapshot.create(ThermalStatus.Severe, null, false, true, false, roomyMemory()),
            );
            const budget = new DosedComputeBudget(
                signals,
                new BudgetPolicy(preferencesOf(true)),
                new FakeBudgetClock(),
                new LoadedModelStore(new CountingLoader()),
                async () => false,
                makeLogger(),
            );

            const answer = await budget.request(noModelNeeds());

            expect(answer.isRefused()).toBe(true);
            expect(answer.reason).toBe(RefusedReason.ThermalSevereOrWorse);
        });

        it('a recording with the Gentle preference off refuses the request', async () => {
            const signals = new FakeDeviceSignals(
                DeviceSignalSnapshot.create(ThermalStatus.Nominal, null, true, true, false, roomyMemory()),
            );
            const budget = new DosedComputeBudget(
                signals,
                new BudgetPolicy(preferencesOf(false)),
                new FakeBudgetClock(),
                new LoadedModelStore(new CountingLoader()),
                async () => false,
                makeLogger(),
            );

            const answer = await budget.request(noModelNeeds());

            expect(answer.isRefused()).toBe(true);
            expect(answer.reason).toBe(RefusedReason.GentleDuringRecordingDisabled);
        });

        it('a Moderate duty snapshot refuses the request', async () => {
            const signals = new FakeDeviceSignals(
                DeviceSignalSnapshot.create(ThermalStatus.Moderate, null, false, true, false, roomyMemory()),
            );
            const budget = new DosedComputeBudget(
                signals,
                new BudgetPolicy(preferencesOf(true)),
                new FakeBudgetClock(),
                new LoadedModelStore(new CountingLoader()),
                async () => false,
                makeLogger(),
            );

            const answer = await budget.request(noModelNeeds());

            expect(answer.isRefused()).toBe(true);
            expect(answer.reason).toBe(RefusedReason.ThermalModerateOrWorse);
        });
    });

    describe('the now rules', () => {
        it('the now budget refuses a Severe-or-worse snapshot', async () => {
            const signals = new FakeDeviceSignals(
                DeviceSignalSnapshot.create(ThermalStatus.Severe, null, false, true, false, roomyMemory()),
            );
            const budget = new NowComputeBudget(signals, new FakeBudgetClock(), new LoadedModelStore(new CountingLoader()), async () => false, makeLogger());

            const answer = await budget.request(noModelNeeds());

            expect(answer.isRefused()).toBe(true);
            expect(answer.reason).toBe(RefusedReason.ThermalSevereOrWorse);
        });

        it('the now budget refuses while a recording is in progress', async () => {
            const signals = new FakeDeviceSignals(
                DeviceSignalSnapshot.create(ThermalStatus.Nominal, null, true, true, false, roomyMemory()),
            );
            const budget = new NowComputeBudget(signals, new FakeBudgetClock(), new LoadedModelStore(new CountingLoader()), async () => false, makeLogger());

            const answer = await budget.request(noModelNeeds());

            expect(answer.isRefused()).toBe(true);
            expect(answer.reason).toBe(RefusedReason.RecordingInProgress);
        });
    });

    describe('the model and memory checks', () => {
        it('a missing model loads once and stays loaded across requests', async () => {
            const loader = new CountingLoader();
            const signals = new FakeDeviceSignals(nominalSnapshot());
            const budget = new NowComputeBudget(signals, new FakeBudgetClock(), new LoadedModelStore(loader), async () => false, makeLogger());

            const granted = await budget.request(asrNeeds());
            const models = granted.getModels();
            const regranted = await budget.request(asrNeeds());

            expect(granted.isGranted()).toBe(true);
            expect(loader.nbLoadsPerModel.get('asr-model')).toBe(1);
            expect(models.get<{ modelId: string }>('asr-model').modelId).toBe('asr-model');
            expect(regranted.isGranted()).toBe(true);
            expect(loader.nbLoadsPerModel.get('asr-model')).toBe(1);
        });

        it('a known memory-short reading defers without loading the model', async () => {
            const loader = new CountingLoader();
            const signals = new FakeDeviceSignals(
                DeviceSignalSnapshot.create(ThermalStatus.Nominal, null, false, true, false, memoryOf(1_000_000_000)),
            );
            const budget = new NowComputeBudget(signals, new FakeBudgetClock(), new LoadedModelStore(loader), async () => false, makeLogger());

            const answer = await budget.request(asrNeeds());

            expect(answer.isDeferred()).toBe(true);
            expect(answer.reason).toBe(DeferredReason.MemoryInsufficient);
            expect(loader.nbLoadsPerModel.has('asr-model')).toBe(false);
        });

        it('an unknown memory reading never blocks a load', async () => {
            const loader = new CountingLoader();
            const signals = new FakeDeviceSignals(
                DeviceSignalSnapshot.create(ThermalStatus.Nominal, null, false, true, false, null),
            );
            const budget = new NowComputeBudget(signals, new FakeBudgetClock(), new LoadedModelStore(loader), async () => false, makeLogger());

            const answer = await budget.request(asrNeeds());

            expect(answer.isGranted()).toBe(true);
            expect(loader.nbLoadsPerModel.get('asr-model')).toBe(1);
        });

        it('a unit without a model receives an empty borrow', async () => {
            const signals = new FakeDeviceSignals(nominalSnapshot());
            const budget = new NowComputeBudget(signals, new FakeBudgetClock(), new LoadedModelStore(new CountingLoader()), async () => false, makeLogger());

            const answer = await budget.request(noModelNeeds());

            expect(answer.isGranted()).toBe(true);
            expect(answer.getModels().isEmpty()).toBe(true);
        });

        it('a borrowed model is never evicted before the report, and may be after', async () => {
            const loader = new CountingLoader();
            const signals = new FakeDeviceSignals(
                DeviceSignalSnapshot.create(ThermalStatus.Nominal, null, false, true, false, memoryOf(2_400_000_000)),
            );
            const budget = new NowComputeBudget(signals, new FakeBudgetClock(), new LoadedModelStore(loader), async () => false, makeLogger());

            const grantedA = await budget.request(UnitNeeds.create('model-a', 2_000_000_000, false));
            expect(grantedA.isGranted()).toBe(true);

            // while model-a is borrowed, model-b does not fit and model-a must not be evicted to make room
            const deferredB = await budget.request(heavyNeeds());
            expect(deferredB.isDeferred()).toBe(true);
            expect(deferredB.reason).toBe(DeferredReason.MemoryInsufficient);
            expect(loader.nbLoadsPerModel.get('model-a')).toBe(1);

            // the borrow keeps model-a loaded: it re-grants without reloading
            const reGrantedA = await budget.request(UnitNeeds.create('model-a', 2_000_000_000, false));
            expect(reGrantedA.isGranted()).toBe(true);
            expect(loader.nbLoadsPerModel.get('model-a')).toBe(1);

            // after the report the borrow ends: model-b's demand evicts model-a
            await budget.report(StepKey.Vad, ComputeBudgetReport.create(1000, true));
            const deferredBAgain = await budget.request(heavyNeeds());
            expect(deferredBAgain.isDeferred()).toBe(true);
            expect(loader.nbLoadsPerModel.get('model-a')).toBe(1);

            const grantedAAgain = await budget.request(UnitNeeds.create('model-a', 2_000_000_000, false));
            expect(grantedAAgain.isGranted()).toBe(true);
            expect(loader.nbLoadsPerModel.get('model-a')).toBe(2);
        });
    });

    describe('the compute target', () => {
        it('the accelerator is taken when the step declares it possible and it is available', async () => {
            const signals = new FakeDeviceSignals(nominalSnapshot());
            const budget = new NowComputeBudget(signals, new FakeBudgetClock(), new LoadedModelStore(new CountingLoader()), async () => true, makeLogger());

            const answer = await budget.request(UnitNeeds.create(null, 0, true));

            expect(answer.isGranted()).toBe(true);
            expect(answer.getTarget().backend).toBe(ExecutionBackend.Accelerator);
        });

        it('an accelerator demand with no available accelerator still grants on cpu', async () => {
            const signals = new FakeDeviceSignals(nominalSnapshot());
            const budget = new NowComputeBudget(signals, new FakeBudgetClock(), new LoadedModelStore(new CountingLoader()), async () => false, makeLogger());

            const answer = await budget.request(UnitNeeds.create(null, 0, true));

            expect(answer.isGranted()).toBe(true);
            expect(answer.getTarget().backend).toBe(ExecutionBackend.Cpu);
        });

        it('a step without the accelerator possibility never reaches the probe', async () => {
            const signals = new FakeDeviceSignals(nominalSnapshot());
            const probe = jest.fn(async () => true);
            const budget = new NowComputeBudget(signals, new FakeBudgetClock(), new LoadedModelStore(new CountingLoader()), probe, makeLogger());

            const answer = await budget.request(UnitNeeds.create(null, 0, false));

            expect(answer.isGranted()).toBe(true);
            expect(answer.getTarget().backend).toBe(ExecutionBackend.Cpu);
            expect(probe).not.toHaveBeenCalled();
        });

        it('the target always carries the only allowed thread count', async () => {
            const signals = new FakeDeviceSignals(nominalSnapshot());
            const budget = new NowComputeBudget(signals, new FakeBudgetClock(), new LoadedModelStore(new CountingLoader()), async () => true, makeLogger());

            const answer = await budget.request(UnitNeeds.create(null, 0, true));

            expect(answer.getTarget().threads).toBe('default');
        });
    });
});
