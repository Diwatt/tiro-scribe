import { DeviceMemorySignal } from '@/Pipeline/DeviceState/DeviceMemorySignal';
import { DeviceState } from '@/Pipeline/DeviceState/DeviceState';
import type { DeviceStateReader } from '@/Pipeline/DeviceState/DeviceStateReader';
import type { Clock } from '@/Pipeline/Clock';
import { ThermalStatus } from '@/Pipeline/DeviceState/ThermalStatus';

/**
 * ComputeBudgetTestHarness - fakes shared by the throttle suites: a fake
 * clock recording the sleeps (and serving the worker's measurements) and a
 * device signals stub whose state the test sets per case.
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

export class FakeDeviceStateReader implements DeviceStateReader {
    private state: DeviceState;

    public constructor(state: DeviceState) {
        this.state = state;
    }

    public setState(state: DeviceState): void {
        this.state = state;
    }

    public async read(): Promise<DeviceState> {
        return this.state;
    }
}

/** Nominal, on a full battery, no power saver, no recording, roomy memory:
 * the dosed baseline. */
export const nominalState = (): DeviceState => {
    return DeviceState.create(ThermalStatus.Nominal, null, false, false, false, 1.0, roomyMemory());
};

export const roomyMemory = (): DeviceMemorySignal => DeviceMemorySignal.create(8_000_000_000, 16_000_000_000, false);

export const memoryOf = (availableBytes: number): DeviceMemorySignal => {
    return DeviceMemorySignal.create(availableBytes, 16_000_000_000, false);
};
