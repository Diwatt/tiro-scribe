import { DeviceMemorySignal } from '@/Pipeline/DeviceSignals/DeviceMemorySignal';
import { DeviceSignalSnapshot } from '@/Pipeline/DeviceSignals/DeviceSignalSnapshot';
import type { DeviceSignals } from '@/Pipeline/DeviceSignals/DeviceSignals';
import type { BudgetClock } from '@/Pipeline/ComputeBudget/BudgetClock';
import { ThermalStatus } from '@/Pipeline/DeviceSignals/ThermalStatus';

/**
 * ComputeBudgetTestHarness - fakes shared by the throttle suites: a manual clock
 * (advance + recorded pauses) and a device signals stub whose snapshot the
 * test sets per case.
 */
export class FakeBudgetClock implements BudgetClock {
    public readonly pauses: number[] = [];
    private now = 0;

    public getNowMs(): number {
        return this.now;
    }

    public advance(durationMs: number): void {
        this.now += durationMs;
    }

    public async wait(durationMs: number): Promise<void> {
        this.pauses.push(durationMs);
        this.now += durationMs;
    }
}

export class FakeDeviceSignals implements DeviceSignals {
    private snapshot: DeviceSignalSnapshot;

    public constructor(snapshot: DeviceSignalSnapshot) {
        this.snapshot = snapshot;
    }

    public setSnapshot(snapshot: DeviceSignalSnapshot): void {
        this.snapshot = snapshot;
    }

    public async getSnapshot(): Promise<DeviceSignalSnapshot> {
        return this.snapshot;
    }
}

/** Nominal, plugged, no power saver, no recording, roomy memory: the dosed baseline. */
export const nominalSnapshot = (): DeviceSignalSnapshot => {
    return DeviceSignalSnapshot.create(ThermalStatus.Nominal, null, false, true, false, roomyMemory());
};

export const roomyMemory = (): DeviceMemorySignal => DeviceMemorySignal.create(8_000_000_000, 16_000_000_000, false);

export const memoryOf = (availableBytes: number): DeviceMemorySignal => {
    return DeviceMemorySignal.create(availableBytes, 16_000_000_000, false);
};
