import { DeviceMemory } from '@/Pipeline/DeviceState/DeviceMemory';
import { DeviceState } from '@/Pipeline/DeviceState/DeviceState';
import type { DeviceStateReader } from '@/Pipeline/DeviceState/DeviceStateReader';
import type { Clock } from '@/Pipeline/Clock';
import { ThermalStatus } from '@/Pipeline/DeviceState/ThermalStatus';

/**
 * ThrottleTestHarness - fakes shared by the throttle suites: one manual
 * clock (in the spirit of Symfony's MockClock: the time never moves on its
 * own) and a device signals stub whose state the test sets per case.
 */
export class PendingSleep {
    public readonly resolved: Promise<void>;
    public readonly durationMs: number;
    public readonly deadlineMs: number;
    private release: (() => void) | null = null;

    private constructor(durationMs: number, deadlineMs: number) {
        this.durationMs = durationMs;
        this.deadlineMs = deadlineMs;
        this.resolved = new Promise<void>((resolve) => {
            this.release = resolve;
        });
    }

    public static after(currentTimeMs: number, durationMs: number): PendingSleep {
        return new PendingSleep(durationMs, currentTimeMs + durationMs);
    }

    /** Whether the deadline is reached at the given time. */
    public isDueAt(currentTimeMs: number): boolean {
        return this.deadlineMs <= currentTimeMs;
    }

    public expire(): void {
        const release = this.release;
        this.release = null;
        release?.();
    }
}

/** The single manual test clock: now() only moves through advance(), sleep()
 * holds until its deadline is reached, and advance() expires every due sleep,
 * earliest deadline first. A zero-length sleep (or one whose deadline already
 * passed) resolves at once, like the real clock. The rendez-vous methods
 * (whenSleepRequested, whenHolding) replace the hold polling: a test waits
 * for the pass to reach its wait instead of probing for it. */
export class ManualClock implements Clock {
    private currentTimeMs = 0;
    private readonly sleeps: PendingSleep[] = [];
    private readonly requestedListeners: Array<(sleep: PendingSleep) => void> = [];
    private readonly holdingListeners: Array<(sleep: PendingSleep) => void> = [];

    public now(): number {
        return this.currentTimeMs;
    }

    public sleep(durationMs: number): Promise<void> {
        const sleep = PendingSleep.after(this.currentTimeMs, durationMs);
        this.sleeps.push(sleep);
        if (sleep.isDueAt(this.currentTimeMs)) {
            this.expireDueSleeps();

            return sleep.resolved;
        }
        this.resolveListeners(this.requestedListeners, sleep);
        this.resolveListeners(this.holdingListeners, sleep);

        return sleep.resolved;
    }

    /** Advances the time and expires every due sleep, earliest deadline first. */
    public advance(durationMs: number): void {
        this.currentTimeMs += durationMs;
        this.expireDueSleeps();
    }

    /** The sleeps the clock still holds: the duty-cycle tests read them. */
    public getPendingSleeps(): readonly PendingSleep[] {
        return [...this.sleeps];
    }

    /** Resolves on the next sleep the pass records, even a zero-length one:
     * the step-by-step landmark of a pass. */
    public whenSleepRequested(): Promise<PendingSleep> {
        return new Promise((resolve) => {
            this.requestedListeners.push(resolve);
        });
    }

    /** Resolves on the next sleep of a positive duration: the pass is held. */
    public whenHolding(): Promise<PendingSleep> {
        return new Promise((resolve) => {
            this.holdingListeners.push(resolve);
        });
    }

    private expireDueSleeps(): void {
        const due = this.sleeps
            .filter((sleep) => sleep.isDueAt(this.currentTimeMs))
            .sort((first, second) => first.deadlineMs - second.deadlineMs);
        for (const sleep of due) {
            const index = this.sleeps.indexOf(sleep);
            this.sleeps.splice(index, 1);
            sleep.expire();
        }
    }

    private resolveListeners(listeners: Array<(sleep: PendingSleep) => void>, sleep: PendingSleep): void {
        for (const listener of listeners) {
            listener(sleep);
        }
        listeners.length = 0;
    }
}

export class FakeDeviceStateReader implements DeviceStateReader {
    private state: DeviceState;
    private chargingListeners: Array<() => void> = [];
    private holdingListeners: Array<() => void> = [];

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
        this.resolveListeners(this.holdingListeners);

        return new Promise((resolve) => {
            this.chargingListeners.push(resolve);
        });
    }

    /** Resolves when the pass registers a charger wait: the deterministic
     * rendez-vous of the hold tests. */
    public whenHoldingForCharging(): Promise<void> {
        return new Promise((resolve) => {
            this.holdingListeners.push(resolve);
        });
    }

    /** Test helper: plugs the phone and resolves the registered waits. */
    public plug(): void {
        this.state = new DeviceState(
            this.state.thermalStatus,
            this.state.thermalHeadroom,
            this.state.isThermalHeadroomMeasured,
            this.state.isRecordingInProgress,
            true,
            this.state.isPowerSaverActive,
            this.state.batteryLevel,
            this.state.memory,
        );
        this.resolveListeners(this.chargingListeners);
    }

    private resolveListeners(listeners: Array<() => void>): void {
        for (const listener of listeners) {
            listener();
        }
        listeners.length = 0;
    }
}

/** Nominal, on a full battery, no power saver, no recording, roomy memory:
 * the dosed baseline. */
export const nominalState = (): DeviceState => {
    return new DeviceState(ThermalStatus.Nominal, null, false, false, false, false, 1.0, roomyMemory());
};

/** Nominal with a measured headroom sitting in the hysteresis band (between
 * the release 0.6 and the downgrade 0.7): neither cold nor strained. */
export const warmState = (): DeviceState => {
    return new DeviceState(ThermalStatus.Nominal, 0.65, true, false, false, false, 1.0, roomyMemory());
};

export const roomyMemory = (): DeviceMemory => new DeviceMemory(8_000_000_000, 16_000_000_000, false, false);

export const memoryOf = (availableBytes: number, isUnderMemoryPressure = false): DeviceMemory => {
    return new DeviceMemory(availableBytes, 16_000_000_000, false, isUnderMemoryPressure);
};

export const pressuredMemory = (): DeviceMemory => memoryOf(3_000_000_000, true);
