import type { DeviceSignalSnapshot } from '../DeviceSignals/DeviceSignalSnapshot';
import { ThermalStatus } from '../DeviceSignals/ThermalStatus';
import { RefusedReason } from './Data/BudgetAnswer';
import { BudgetPacing } from './Data/BudgetPacing';
import type { BudgetPreferences } from './Data/BudgetPreferences';
import { PaceChoice } from './Data/PaceChoice';

/**
 * BudgetPolicyDecisionMaker - the decision table from the phone signals to a duty-cycle
 * pacing (docs/plan-pipeline-live-differe.md § 4). Outside a recording the
 * thermal level sets the base pacing; during a recording only Gentle (opt-in,
 * measured activation criterion) or a pause is allowed. A thermal headroom
 * rising past the downgrade threshold (Android API 31+, 0 = cool, 1.0 = the
 * SEVERE threshold) or an active power saver downgrades one level before the
 * next level is crossed. The now mode ignores the budget but still respects
 * Severe-or-worse and the recording priority. The pause factors are tuned by
 * the device proof protocol, not by hand.
 */
export class BudgetPolicyDecisionMaker {
    public static readonly GENTLE_FACTOR = 1.0;
    public static readonly NORMAL_FACTOR = 0.1;
    public static readonly MAX_PAUSE_MS = 30000;
    public static readonly HEADROOM_DOWNGRADE_THRESHOLD = 0.35;

    public constructor(private readonly preferences: BudgetPreferences) {}

    /** The single pace decision with its refusal reason: the budget reads
     * the choice and never re-derives a refusal. */
    public choosePace(snapshot: DeviceSignalSnapshot): PaceChoice {
        const pacing = this.getPacingOf(snapshot);
        if (pacing !== BudgetPacing.Paused) {
            return PaceChoice.create(pacing, null);
        }

        return PaceChoice.create(pacing, this.getRefusalReasonOf(snapshot));
    }

    /** The refusal reason of a Paused pacing; a non-paused pacing carries
     * no reason. */
    private getRefusalReasonOf(snapshot: DeviceSignalSnapshot): RefusedReason {
        if (snapshot.isThermalSevereOrWorse()) {
            return RefusedReason.ThermalSevereOrWorse;
        }
        if (snapshot.isRecordingInProgress) {
            return snapshot.isThermalLightOrWorse()
                ? RefusedReason.ThermalLightOrWorse
                : RefusedReason.GentleDuringRecordingDisabled;
        }

        return RefusedReason.ThermalModerateOrWorse;
    }

    private getPacingOf(snapshot: DeviceSignalSnapshot): BudgetPacing {
        if (snapshot.isThermalSevereOrWorse()) {
            return BudgetPacing.Paused;
        }
        if (snapshot.isRecordingInProgress) {
            return this.getRecordingPacingOf(snapshot);
        }

        return this.getDutyPacingOf(snapshot);
    }

    /** Duty cycle: the pause after a unit is that unit's duration times the
     * pacing factor (Gentle 1.0 means half of the time active), capped at
     * MAX_PAUSE_MS. Full and Paused never wait (the scheduler stops the queue
     * before asking a Paused pause). */
    public getPauseAfter(pacing: BudgetPacing, lastUnitDurationMs: number): number {
        if (pacing === BudgetPacing.Gentle) {
            return this.getCappedPauseOf(lastUnitDurationMs, BudgetPolicyDecisionMaker.GENTLE_FACTOR);
        }
        if (pacing === BudgetPacing.Normal) {
            return this.getCappedPauseOf(lastUnitDurationMs, BudgetPolicyDecisionMaker.NORMAL_FACTOR);
        }

        return 0;
    }

    private getCappedPauseOf(lastUnitDurationMs: number, factor: number): number {
        return Math.min(Math.round(lastUnitDurationMs * factor), BudgetPolicyDecisionMaker.MAX_PAUSE_MS);
    }

    private getRecordingPacingOf(snapshot: DeviceSignalSnapshot): BudgetPacing {
        if (snapshot.isThermalLightOrWorse()) {
            return BudgetPacing.Paused;
        }
        if (!this.preferences.isGentleDuringRecordingEnabled) {
            return BudgetPacing.Paused;
        }

        return this.getDowngradedPacingOf(snapshot, BudgetPacing.Gentle);
    }

    private getDutyPacingOf(snapshot: DeviceSignalSnapshot): BudgetPacing {
        if (snapshot.thermalStatus === ThermalStatus.Nominal) {
            return this.getDowngradedPacingOf(snapshot, BudgetPacing.Normal);
        }
        if (snapshot.thermalStatus === ThermalStatus.Light) {
            return this.getDowngradedPacingOf(snapshot, BudgetPacing.Gentle);
        }

        return BudgetPacing.Paused;
    }

    /** One level down (Normal -> Gentle -> Paused) when the headroom rises
     * past the downgrade threshold or the power saver is on: slow before the
     * next level is crossed. */
    private getDowngradedPacingOf(snapshot: DeviceSignalSnapshot, pacing: BudgetPacing): BudgetPacing {
        const isHeadroomStrained = snapshot.hasThermalHeadroomAbove(BudgetPolicyDecisionMaker.HEADROOM_DOWNGRADE_THRESHOLD);
        const isStrained = isHeadroomStrained || snapshot.isPowerSaverActive;
        if (!isStrained) {
            return pacing;
        }
        if (pacing === BudgetPacing.Normal) {
            return BudgetPacing.Gentle;
        }

        return BudgetPacing.Paused;
    }
}
