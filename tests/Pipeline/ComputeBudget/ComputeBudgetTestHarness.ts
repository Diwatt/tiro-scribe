import { DeviceMemory } from '@/Pipeline/DeviceState/DeviceMemory';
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

    /** Whether a charger wait is currently held: a drain reached it and waits. */
    public get isHoldingForCharging(): boolean {
        return this.chargingListeners.length > 0;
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

export const roomyMemory = (): DeviceMemory => new DeviceMemory(8_000_000_000, 16_000_000_000, false);

export const memoryOf = (availableBytes: number): DeviceMemory => {
    return new DeviceMemory(availableBytes, 16_000_000_000, false);
};

/** A clock whose waits hold until the test releases them: a deterministic
 * interruption point inside a drain. open() releases everything at once for
 * the unrestricted resume; releaseOne() advances a drain by exactly one wait
 * and keeps the clock closed. */
export class GatedClock implements Clock {
    private readonly gates: Array<() => void> = [];
    private nbNowCalls = 0;
    private isOpen = false;

    public now(): number {
        this.nbNowCalls += 1;

        return this.nbNowCalls * 1_000;
    }

    public async sleep(_durationMs: number): Promise<void> {
        if (this.isOpen) {
            return;
        }
        await new Promise<void>((resolve) => {
            this.gates.push(resolve);
        });
    }

    /** Whether a wait is currently held: a drain reached it and waits. */
    public get isHolding(): boolean {
        return this.gates.length > 0;
    }

    public open(): void {
        this.isOpen = true;
        for (const release of this.gates) {
            release();
        }
        this.gates.length = 0;
    }

    /** Releases exactly one held wait and keeps the clock closed. */
    public releaseOne(): void {
        const release = this.gates.shift();
        release?.();
    }
}
