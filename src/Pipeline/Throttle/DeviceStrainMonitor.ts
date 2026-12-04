import { Container } from '@/Core/Container';
import type { DeviceState } from '../DeviceState/DeviceState';
import { WaitReason } from './Data/JobAdmission';
import type { Pace } from './Data/Pace';
import { PaceDecision } from './Data/PaceDecision';
import { ResumeCondition } from './Data/ResumeCondition';

/**
 * DeviceStrainMonitor - watches the device strain and slows the pace one
 * level down before the next level is crossed: a measured thermal headroom
 * rising past the downgrade threshold (Android API 31+, 0 = cool, 1.0 = the
 * SEVERE threshold - the OS may legitimately answer 0.5-0.9 while still
 * Nominal, so the downgrade only trusts measured values, never the
 * level-derived estimates) or an active power saver. The headroom rule
 * carries a hysteresis: it engages past HEADROOM_DOWNGRADE_THRESHOLD and
 * releases at or under HEADROOM_RELEASE_THRESHOLD, so a value oscillating
 * around the threshold cannot chatter the pace. A state without a measured
 * headroom resets the latch: the rule never stays engaged on stale grounds.
 * A slowed pace stays runnable on Gentle; reaching Paused waits on the
 * strain's own resume condition - the headroom or the power saver, never a
 * thermal or battery level.
 */
export class DeviceStrainMonitor {
    public static readonly HEADROOM_DOWNGRADE_THRESHOLD = 0.7;
    public static readonly HEADROOM_RELEASE_THRESHOLD = 0.6;

    private isHeadroomEngaged = false;

    public applyTo(state: DeviceState, pace: Pace): PaceDecision {
        this.updateHeadroomEngagementOf(state);
        if (this.isHeadroomEngaged) {
            return PaceDecision.slowedDown(pace, WaitReason.ThermalHeadroomLow, ResumeCondition.DeviceCooled);
        }
        if (state.isPowerSaverActive) {
            return PaceDecision.slowedDown(pace, WaitReason.PowerSaverActive, ResumeCondition.PowerSaverDisabled);
        }

        return PaceDecision.granted(pace);
    }

    /** Cuts past the downgrade threshold, releases at or under the release
     * one; an unmeasured headroom (iOS estimate, Android NaN) never engages
     * and clears the latch. */
    private updateHeadroomEngagementOf(state: DeviceState): void {
        if (!state.isThermalHeadroomMeasured) {
            this.isHeadroomEngaged = false;

            return;
        }
        if (this.isHeadroomEngaged) {
            this.isHeadroomEngaged = (state.thermalHeadroom ?? 0) > DeviceStrainMonitor.HEADROOM_RELEASE_THRESHOLD;

            return;
        }
        this.isHeadroomEngaged = (state.thermalHeadroom ?? 0) > DeviceStrainMonitor.HEADROOM_DOWNGRADE_THRESHOLD;
    }
}

Container.register(DeviceStrainMonitor, () => new DeviceStrainMonitor());
