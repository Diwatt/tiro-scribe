import { Container } from '@/Core/Container';
import type { DeviceState } from '../DeviceState/Value/DeviceState';
import { WaitReason } from './Value/JobAdmission';
import { GrantedPace } from './Value/GrantedPace';
import { Pace } from './Value/Pace';
import { WaitingPace } from './Value/WaitingPace';
import { ResumeCondition } from './Value/ResumeCondition';

/**
 * DeviceStrainMonitor - slows the pace one level down under device strain: a measured thermal headroom
 * past the downgrade threshold (with a release hysteresis, never on estimated values) or an active power saver.
 */
export class DeviceStrainMonitor {
    public static readonly HEADROOM_DOWNGRADE_THRESHOLD = 0.7;
    public static readonly HEADROOM_RELEASE_THRESHOLD = 0.6;

    private isHeadroomEngaged = false;

    public applyTo(state: DeviceState, pace: Pace): GrantedPace | WaitingPace {
        this.updateHeadroomEngagement(state);
        if (this.isHeadroomEngaged) {
            return DeviceStrainMonitor.slowDown(pace, WaitReason.ThermalHeadroomLow, ResumeCondition.DeviceCooled);
        }
        if (state.isPowerSaverActive) {
            return DeviceStrainMonitor.slowDown(pace, WaitReason.PowerSaverActive, ResumeCondition.PowerSaverDisabled);
        }

        return new GrantedPace(pace);
    }

    /** One pace level down: Normal runs on Gentle, Gentle reaches Paused and waits on the strain's resume condition. */
    private static slowDown(pace: Pace, reason: WaitReason, resumeWhen: ResumeCondition): GrantedPace | WaitingPace {
        return pace === Pace.Normal ? new GrantedPace(Pace.Gentle) : new WaitingPace(reason, resumeWhen);
    }

    /** Cuts past the downgrade threshold, releases at or under the release
     * one; an unmeasured headroom (iOS estimate, Android NaN) never engages
     * and clears the latch. */
    private updateHeadroomEngagement(state: DeviceState): void {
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
