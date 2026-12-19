import { DeviceState } from '../../../DeviceState/Value/DeviceState';

/**
 * StrainLatch - the hysteresis of the measured thermal headroom: it engages
 * past the downgrade threshold, holds through the band and releases at the
 * release threshold. An unmeasured headroom (iOS estimate, Android NaN) never
 * engages and clears the latch.
 */
export class StrainLatch {
    private constructor(public readonly isEngaged: boolean) {}

    public static released(): StrainLatch {
        return new StrainLatch(false);
    }

    public withReading(deviceState: DeviceState): StrainLatch {
        if (!deviceState.isThermalHeadroomMeasured) {
            return StrainLatch.released();
        }
        const headroom = deviceState.thermalHeadroom ?? 0;
        if (this.isEngaged) {
            return new StrainLatch(headroom > DeviceState.HEADROOM_RELEASE_THRESHOLD);
        }

        return new StrainLatch(headroom > DeviceState.HEADROOM_DOWNGRADE_THRESHOLD);
    }
}
