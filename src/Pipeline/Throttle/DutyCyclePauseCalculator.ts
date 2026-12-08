import { Container } from '@/Core/Container';
import type { DeviceState } from '../DeviceState/Value/DeviceState';
import { ThermalStatus } from '../DeviceState/Value/ThermalStatus';
import { DeviceStrainMonitor } from './DeviceStrainMonitor';
import { Pace } from './Value/Pace';

/**
 * DutyCyclePauseCalculator - the duty-cycle arithmetic: the pause after a job is that
 * job's duration times the pace factor (Gentle 1.0 means half of the time
 * active), capped at MAX_PAUSE_MS. Full and Paused never pause. A Normal pace
 * on a cold device pauses for nothing - the duty cycle exists to bound the
 * self-heating, and a Nominal device without strain has nothing to bound.
 * The cold test follows the strain monitor's release threshold, and the
 * headroom leg only binds a measured value: an estimated one (iOS, Android
 * NaN) never blocks the zero. An unknown state (null) never earns the zero:
 * the pause falls back to the full one of the pace.
 */
export class DutyCyclePauseCalculator {
    public static readonly GENTLE_FACTOR = 1.0;
    public static readonly NORMAL_FACTOR = 0.1;
    public static readonly MAX_PAUSE_MS = 30000;

    public getPauseAfter(pace: Pace, lastJobDurationMs: number, state: DeviceState | null): number {
        if (pace === Pace.Normal && state !== null && DutyCyclePauseCalculator.isCold(state)) {
            return 0;
        }

        return this.getFullPauseAfter(pace, lastJobDurationMs);
    }

    /** The pause of the pace whatever the device state. */
    public getFullPauseAfter(pace: Pace, lastJobDurationMs: number): number {
        if (pace === Pace.Gentle) {
            return this.getCappedPauseOf(lastJobDurationMs, DutyCyclePauseCalculator.GENTLE_FACTOR);
        }
        if (pace === Pace.Normal) {
            return this.getCappedPauseOf(lastJobDurationMs, DutyCyclePauseCalculator.NORMAL_FACTOR);
        }

        return 0;
    }

    /** Nominal, no power saver, and - when the headroom is measured - under
     * the strain release threshold: nothing to cool, nothing to bound. */
    private static isCold(state: DeviceState): boolean {
        return (
            state.thermalStatus === ThermalStatus.Nominal &&
            !state.isPowerSaverActive &&
            (!state.isThermalHeadroomMeasured ||
                (state.thermalHeadroom ?? 0) <= DeviceStrainMonitor.HEADROOM_RELEASE_THRESHOLD)
        );
    }

    private getCappedPauseOf(lastJobDurationMs: number, factor: number): number {
        return Math.min(Math.round(lastJobDurationMs * factor), DutyCyclePauseCalculator.MAX_PAUSE_MS);
    }
}

Container.register(DutyCyclePauseCalculator, () => new DutyCyclePauseCalculator());
