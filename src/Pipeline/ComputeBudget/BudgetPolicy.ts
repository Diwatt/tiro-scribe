import type { DeviceSignalSnapshot } from '../DeviceSignals/DeviceSignalSnapshot';
import { ThermalStatus } from '../DeviceSignals/ThermalStatus';
import type { BudgetPreferences } from './BudgetPreferences';
import { BudgetRegime } from './BudgetRegime';

/**
 * BudgetPolicy - the decision table from the phone signals to a duty-cycle
 * regime (docs/plan-pipeline-live-differe.md § 4). Outside a recording the
 * thermal level sets the base regime; during a recording only Gentle (opt-in,
 * measured activation criterion) or a pause is allowed. A thermal headroom
 * rising past the downgrade threshold (Android API 31+, 0 = cool, 1.0 = the
 * SEVERE threshold) or an active power saver downgrades one level before the
 * next level is crossed. The now mode ignores the budget but still respects
 * Severe-or-worse and the recording priority. The pause factors are tuned by
 * the device proof protocol, not by hand.
 */
export class BudgetPolicy {
    public static readonly GENTLE_FACTOR = 1.0;
    public static readonly NORMAL_FACTOR = 0.1;
    public static readonly MAX_PAUSE_MS = 30000;
    public static readonly HEADROOM_DOWNGRADE_THRESHOLD = 0.35;

    public constructor(private readonly preferences: BudgetPreferences) {}

    public getRegimeOf(snapshot: DeviceSignalSnapshot): BudgetRegime {
        if (snapshot.isThermalSevereOrWorse()) {
            return BudgetRegime.Paused;
        }
        if (snapshot.isRecordingInProgress) {
            return this.recordingRegimeOf(snapshot);
        }

        return this.dutyRegimeOf(snapshot);
    }

    public isNowRunAllowed(snapshot: DeviceSignalSnapshot): boolean {
        return !snapshot.isThermalSevereOrWorse() && !snapshot.isRecordingInProgress;
    }

    /** Duty cycle: the pause after a unit is that unit's duration times the
     * regime factor (Gentle 1.0 means half of the time active), capped at
     * MAX_PAUSE_MS. Full and Paused never wait (the scheduler stops the queue
     * before asking a Paused pause). */
    public getPauseMsOf(regime: BudgetRegime, lastUnitDurationMs: number): number {
        if (regime === BudgetRegime.Gentle) {
            return this.cappedPauseOf(lastUnitDurationMs, BudgetPolicy.GENTLE_FACTOR);
        }
        if (regime === BudgetRegime.Normal) {
            return this.cappedPauseOf(lastUnitDurationMs, BudgetPolicy.NORMAL_FACTOR);
        }

        return 0;
    }

    private cappedPauseOf(lastUnitDurationMs: number, factor: number): number {
        return Math.min(Math.round(lastUnitDurationMs * factor), BudgetPolicy.MAX_PAUSE_MS);
    }

    private recordingRegimeOf(snapshot: DeviceSignalSnapshot): BudgetRegime {
        if (snapshot.isThermalLightOrWorse()) {
            return BudgetRegime.Paused;
        }
        if (!this.preferences.isGentleDuringRecordingEnabled()) {
            return BudgetRegime.Paused;
        }

        return this.downgradedOf(snapshot, BudgetRegime.Gentle);
    }

    private dutyRegimeOf(snapshot: DeviceSignalSnapshot): BudgetRegime {
        if (snapshot.thermalStatus === ThermalStatus.Nominal) {
            return this.downgradedOf(snapshot, BudgetRegime.Normal);
        }
        if (snapshot.thermalStatus === ThermalStatus.Light) {
            return this.downgradedOf(snapshot, BudgetRegime.Gentle);
        }

        return BudgetRegime.Paused;
    }

    /** One level down (Normal -> Gentle -> Paused) when the headroom rises
     * past the downgrade threshold or the power saver is on: slow before the
     * next level is crossed. */
    private downgradedOf(snapshot: DeviceSignalSnapshot, regime: BudgetRegime): BudgetRegime {
        const isHeadroomStrained = snapshot.hasThermalHeadroomAbove(BudgetPolicy.HEADROOM_DOWNGRADE_THRESHOLD);
        const isStrained = isHeadroomStrained || snapshot.isPowerSaverActive;
        if (!isStrained) {
            return regime;
        }
        if (regime === BudgetRegime.Normal) {
            return BudgetRegime.Gentle;
        }

        return BudgetRegime.Paused;
    }
}
