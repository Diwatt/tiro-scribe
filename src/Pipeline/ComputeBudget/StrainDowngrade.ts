import { Container } from '@/Core/Container';
import type { DeviceState } from '../DeviceState/DeviceState';
import { DeferredReason } from './Data/BudgetAnswer';
import type { Pace } from './Data/Pace';
import { PaceDecision, PaceWaitCause } from './Data/PaceDecision';

/**
 * StrainDowngrade - the strain overlay of the pace table: a thermal headroom
 * rising past the downgrade threshold (Android API 31+, 0 = cool, 1.0 = the
 * SEVERE threshold) or an active power saver slows the pace one level down
 * before the next level is crossed. A slowed pace stays runnable on Gentle;
 * reaching Paused waits on the strain's own cause - the headroom or the
 * power saver, never a thermal or battery level.
 */
export class StrainDowngrade {
    public static readonly HEADROOM_DOWNGRADE_THRESHOLD = 0.35;

    public applyTo(state: DeviceState, pace: Pace): PaceDecision {
        if (!this.isStrained(state)) {
            return PaceDecision.run(pace);
        }

        return PaceDecision.slowedDown(pace, this.getReasonOf(state), PaceWaitCause.Cooling);
    }

    private isStrained(state: DeviceState): boolean {
        return state.hasThermalHeadroomAbove(StrainDowngrade.HEADROOM_DOWNGRADE_THRESHOLD) || state.isPowerSaverActive;
    }

    private getReasonOf(state: DeviceState): DeferredReason {
        return state.hasThermalHeadroomAbove(StrainDowngrade.HEADROOM_DOWNGRADE_THRESHOLD)
            ? DeferredReason.ThermalHeadroomStrained
            : DeferredReason.PowerSaverActive;
    }
}

Container.register(StrainDowngrade, () => new StrainDowngrade());
