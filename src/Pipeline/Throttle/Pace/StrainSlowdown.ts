import { Container } from '@/Core/Container';
import type { DeviceState } from '../../DeviceState/Value/DeviceState';
import { ResumeCondition } from '../Postponement/Value/ResumeCondition';
import { WaitReason } from '../Postponement/Value/WaitReason';
import { GrantedPace } from './Value/GrantedPace';
import { Pace } from './Value/Pace';
import { Ruling } from './Value/Ruling';
import type { StrainLatch } from './Value/StrainLatch';
import { WaitingPace } from './Value/WaitingPace';

/**
 * StrainSlowdown - slows the pace one level down under device strain: a
 * measured thermal headroom past the downgrade threshold (with a release
 * hysteresis, never on estimated values) or an active power saver.
 */
export class StrainSlowdown {
    public apply(deviceState: DeviceState, pace: Pace, strainLatch: StrainLatch): Ruling {
        const nextStrainLatch = strainLatch.withReading(deviceState);
        if (nextStrainLatch.isEngaged) {
            return new Ruling(
                StrainSlowdown.slowDown(pace, WaitReason.ThermalHeadroomLow, ResumeCondition.DeviceCooled),
                nextStrainLatch,
            );
        }
        if (deviceState.isPowerSaverActive) {
            return new Ruling(
                StrainSlowdown.slowDown(pace, WaitReason.PowerSaverActive, ResumeCondition.PowerSaverDisabled),
                nextStrainLatch,
            );
        }

        return new Ruling(new GrantedPace(pace), nextStrainLatch);
    }

    /** One pace level down: Normal runs on Gentle, Gentle reaches Paused and
     * waits on the strain's resume condition. */
    private static slowDown(pace: Pace, reason: WaitReason, resumeWhen: ResumeCondition): GrantedPace | WaitingPace {
        if (pace === Pace.Normal) {
            return new GrantedPace(Pace.Gentle);
        }

        return new WaitingPace(reason, resumeWhen);
    }
}

Container.register(StrainSlowdown, () => new StrainSlowdown());
