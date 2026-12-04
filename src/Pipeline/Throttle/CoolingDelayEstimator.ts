import { Container } from '@/Core/Container';

/**
 * CoolingDelayEstimator - the adaptive anti-chatter floor of the cooling wait: each
 * thermal wait sleeps the learned delay, then a re-read DeviceState settles
 * whether the device cooled (delay shrinks) or is still strained (delay
 * grows), so a device that sheds heat in seconds loses seconds - not the
 * blind fixed delay it used to sleep. The ceiling stays low because a probe
 * only costs a re-read: a slow-dissipating device keeps re-probing every
 * minute at most instead of falling into multi-minute blind waits. The
 * growth also keeps the probe away from the OS coarse thermal steps: a
 * platform level that lingers never pulls the wait back down. The values are
 * calibration results - update them from the device proof pass only, never
 * per deployment.
 */
export class CoolingDelayEstimator {
    /** The probe delay itself: re-reading DeviceState is free, so the floor
     * is the probe. */
    public static readonly INITIAL_DELAY_MS = 8000;
    public static readonly MIN_DELAY_MS = 8000;
    public static readonly MAX_DELAY_MS = 60000;
    public static readonly GROWTH_FACTOR = 1.5;
    public static readonly SHRINK_FACTOR = 0.75;

    private delayMs = CoolingDelayEstimator.INITIAL_DELAY_MS;

    public getRetryDelayMs(): number {
        return this.delayMs;
    }

    /** The re-read still carries a thermal reason: the probe was too short. */
    public registerStillStrained(): void {
        this.delayMs = Math.min(Math.round(this.delayMs * CoolingDelayEstimator.GROWTH_FACTOR), CoolingDelayEstimator.MAX_DELAY_MS);
    }

    /** The thermal reason lifted: the device cooled within the probe. */
    public registerCooled(): void {
        this.delayMs = Math.max(Math.round(this.delayMs * CoolingDelayEstimator.SHRINK_FACTOR), CoolingDelayEstimator.MIN_DELAY_MS);
    }
}

Container.register(CoolingDelayEstimator, () => new CoolingDelayEstimator());
