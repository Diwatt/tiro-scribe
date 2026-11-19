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
    private chargingListeners: Array<() => void> = [];

    public constructor(state: DeviceState) {
        this.state = state;
    }

    public setState(state: DeviceState): void {
        this.state = state;
    }

    public async read(): Promise<DeviceState> {
        return this.state;
    }

    /** The recorded wait: every registered listener resolves when the test
     * plugs the phone (plug()). */
    public whenCharging(): Promise<void> {
        return new Promise((resolve) => {
            this.chargingListeners.push(resolve);
        });
    }

    /** Test helper: plugs the phone and resolves the registered waits. */
    public plug(): void {
        this.state = new DeviceState(
            this.state.thermalStatus,
            this.state.thermalHeadroom,
            this.state.isRecordingInProgress,
            true,
            this.state.isPowerSaverActive,
            this.state.batteryLevel,
            this.state.memory,
        );
        const listeners = this.chargingListeners;
        this.chargingListeners = [];
        for (const listener of listeners) {
            listener();
        }
    }
}

/** Nominal, on a full battery, no power saver, no recording, roomy memory:
 * the dosed baseline. */
export const nominalState = (): DeviceState => {
    return new DeviceState(ThermalStatus.Nominal, null, false, false, false, 1.0, roomyMemory());
};

export const roomyMemory = (): DeviceMemorySignal => new DeviceMemorySignal(8_000_000_000, 16_000_000_000, false);

export const memoryOf = (availableBytes: number): DeviceMemorySignal => {
    return new DeviceMemorySignal(availableBytes, 16_000_000_000, false);
};
