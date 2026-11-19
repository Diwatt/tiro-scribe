import { DeviceMemorySignal } from '@/Pipeline/DeviceSignals/DeviceMemorySignal';
import { DeviceSignalSnapshot } from '@/Pipeline/DeviceSignals/DeviceSignalSnapshot';
import type { DeviceSignals } from '@/Pipeline/DeviceSignals/DeviceSignals';
import type { Clock } from '@/Pipeline/Clock';
import { ThermalStatus } from '@/Pipeline/DeviceSignals/ThermalStatus';

/**
 * ComputeBudgetTestHarness - fakes shared by the throttle suites: a fake
 * clock recording the sleeps (and serving the worker's measurements) and a
 * device signals stub whose snapshot the test sets per case.
 */
export class FakeClock implements Clock {
    public readonly pauses: number[] = [];
    private nowMs = 0;

    public now(): number {
        return this.nowMs;
    }

    public async sleep(durationMs: number): Promise<void> {
        this.pauses.push(durationMs);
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
