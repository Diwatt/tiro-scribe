import { Container } from '@/Core/Container';
import { Statistics } from '@/Math';
import { ThermalStatus } from '../../DeviceState/Value/ThermalStatus';

/**
 * PassAccumulator - the working object of one pass: jobs seen per power source,
 * stable streak and hold-off, last ordered thermal plateau, long-segment RTF
 * window and thermal spread. The throttle creates a fresh one per pass.
 */
export class PassAccumulator {
    public static readonly RECENT_LONG_RTFS_WINDOW = 3;

    private nbChargingJobs = 0;
    private nbBatteryJobs = 0;
    private stableStreak = 0;
    private holdOffRemaining = 0;
    private lastThermalStatus: ThermalStatus | null = null;
    private readonly recentLongRtfs: number[] = [];
    private nbLongSegmentsSeen = 0;
    private nbLongSegmentsSinceRtfBrake = 0;
    private readonly nbJobsByThermalStatus: Record<ThermalStatus, number> =
        PassAccumulator.createEmptyNbJobsByThermalStatus();

    public addLongSegmentRtf(rtf: number): void {
        this.nbLongSegmentsSeen += 1;
        this.nbLongSegmentsSinceRtfBrake += 1;
        this.recentLongRtfs.push(rtf);
        if (this.recentLongRtfs.length > PassAccumulator.RECENT_LONG_RTFS_WINDOW) {
            this.recentLongRtfs.shift();
        }
    }

    /** Consumes one hold-off job and restarts the stable count: no promotion
     * happens inside a hold-off. */
    public consumeHoldOffJob(): void {
        this.holdOffRemaining -= 1;
        this.stableStreak = 0;
    }

    /** Consumes the drift window after an RTF-drift brake: the next brake
     * needs a fresh window of long segments under the new ratio. */
    public consumeRtfDriftWindow(): void {
        this.nbLongSegmentsSinceRtfBrake = 0;
        this.recentLongRtfs.length = 0;
    }

    public countJob(isCharging: boolean): void {
        if (isCharging) {
            this.nbChargingJobs += 1;
        } else {
            this.nbBatteryJobs += 1;
        }
    }

    /** Counts one stable job and answers the stable streak so far. */
    public countStableJob(): number {
        this.stableStreak += 1;
        const stableStreak = this.stableStreak;

        return stableStreak;
    }

    public countThermalStatus(thermalStatus: ThermalStatus): void {
        this.nbJobsByThermalStatus[thermalStatus] += 1;
    }

    public getLastThermalStatus(): ThermalStatus | null {
        return this.lastThermalStatus;
    }

    public getNbJobsByThermalStatus(): Readonly<Record<ThermalStatus, number>> {
        return { ...this.nbJobsByThermalStatus };
    }

    public getNbLongSegmentsSeen(): number {
        return this.nbLongSegmentsSeen;
    }

    public getNbLongSegmentsSinceRtfBrake(): number {
        return this.nbLongSegmentsSinceRtfBrake;
    }

    /** Median of the last long-segment RTFs (the drift window), null before
     * the first long segment of the pass. */
    public getRecentLongRtf(): number | null {
        if (this.recentLongRtfs.length === 0) {
            return null;
        }

        return Statistics.getMedianOf(this.recentLongRtfs);
    }

    public getRecentLongRtfs(): readonly number[] {
        return [...this.recentLongRtfs];
    }

    public hasHoldOff(): boolean {
        return this.holdOffRemaining > 0;
    }

    public hasObservedJobs(isCharging: boolean): boolean {
        if (isCharging) {
            return this.nbChargingJobs > 0;
        }

        return this.nbBatteryJobs > 0;
    }

    /** Restarts the stable count after a promotion. */
    public restartStableCount(): void {
        this.stableStreak = 0;
    }

    public setLastThermalStatus(thermalStatus: ThermalStatus): void {
        this.lastThermalStatus = thermalStatus;
    }

    /** Arms the hold-off of the next jobs and restarts the stable count: no
     * promotion happens while a hold-off is armed. */
    public startHoldOff(nbJobs: number): void {
        this.holdOffRemaining = nbJobs;
        this.stableStreak = 0;
    }

    private static createEmptyNbJobsByThermalStatus(): Record<ThermalStatus, number> {
        const counts = {} as Record<ThermalStatus, number>;
        for (const thermalStatus of Object.values(ThermalStatus)) {
            counts[thermalStatus] = 0;
        }

        return counts;
    }
}

Container.register(PassAccumulator, () => new PassAccumulator());
