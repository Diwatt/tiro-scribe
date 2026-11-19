import { DeviceSignalSnapshot } from '@/Pipeline/Throttle/DeviceSignalSnapshot';
import type { DeviceSignals } from '@/Pipeline/Throttle/DeviceSignals';
import type { SchedulerClock } from '@/Pipeline/Throttle/SchedulerClock';
import { ThermalStatus } from '@/Pipeline/Throttle/ThermalStatus';

/**
 * ThrottleTestHarness - fakes shared by the throttle suites: a manual clock
 * (advance + recorded pauses) and a device signals stub whose snapshot the
 * test sets per case.
 */
export class FakeSchedulerClock implements SchedulerClock {
    public readonly pauses: number[] = [];
    private now = 0;

    public nowMs(): number {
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

/** Nominal, plugged, no power saver, no recording: the dosed baseline. */
export const nominalSnapshot = (): DeviceSignalSnapshot => {
    return DeviceSignalSnapshot.create(ThermalStatus.Nominal, null, false, true, false);
};
