import type { DeviceState } from '../DeviceState/DeviceState';
import { ThermalStatus } from '../DeviceState/ThermalStatus';
import { RefusedReason } from './Data/BudgetAnswer';
import { Pace } from './Data/Pace';
import { PaceDecision } from './Data/PaceDecision';
import type { PaceSettings } from './Data/PaceSettings';

/**
 * PaceRules - the decision table from the phone state to a duty-cycle pacing
 * (docs/plan-pipeline-live-differe.md § 4). Outside a recording the thermal
 * level sets the base pacing; during a recording only Gentle (opt-in, measured
 * activation criterion) or a pause is allowed. A thermal headroom rising past
 * the downgrade threshold (Android API 31+, 0 = cool, 1.0 = the SEVERE
 * threshold) or an active power saver downgrades one level before the next
 * level is crossed. Charging with a nominal thermal reaches Full - the only
 * Full path of the duty pipeline; on battery the level adjusts the thermal
 * pacing (one level down under the downgrade level, Paused under the low
 * level; an unknown level never adjusts). During a recording a battery under
 * the reserved level pauses the pipeline - the recording must hold through the
 * session. The now mode ignores the budget but still respects Severe-or-worse
 * and the recording priority. The factors and the battery thresholds are tuned
 * by the device proof protocol, not by hand.
 */
export class PaceRules {
    public static readonly GENTLE_FACTOR = 1.0;
    public static readonly NORMAL_FACTOR = 0.1;
    public static readonly MAX_PAUSE_MS = 30000;
    public static readonly HEADROOM_DOWNGRADE_THRESHOLD = 0.35;
    // TO CALIBRATE: battery thresholds (level 0-1 via expo-battery) - the
    // device proof pass measures the drain per window per pacing to tune them.
    public static readonly BATTERY_DOWNGRADE_LEVEL = 0.5;
    public static readonly BATTERY_RESERVED_FOR_RECORDING_LEVEL = 0.5;
    public static readonly BATTERY_LOW_LEVEL = 0.2;
    public static readonly BATTERY_CRITICAL_LEVEL = 0.1;

    public constructor(private readonly settings: PaceSettings) {}

    /** The single pace decision with its refusal reason: the branch that
     * pauses names its own reason - the budget reads the decision and never
     * re-derives a refusal. */
    public determinePace(state: DeviceState): PaceDecision {
        if (state.isThermalSevereOrWorse()) {
            return new PaceDecision(Pace.Paused, RefusedReason.ThermalSevereOrWorse);
        }
        if (state.isRecordingInProgress) {
            return this.getRecordingDecisionOf(state);
        }

        return this.getDutyDecisionOf(state);
    }

    /** Duty cycle: the pause after a unit is that unit's duration times the
     * pacing factor (Gentle 1.0 means half of the time active), capped at
     * MAX_PAUSE_MS. Full and Paused never wait (the scheduler stops the queue
     * before asking a Paused pause). */
    public getPauseAfter(pace: Pace, lastUnitDurationMs: number): number {
        if (pace === Pace.Gentle) {
            return this.getCappedPauseOf(lastUnitDurationMs, PaceRules.GENTLE_FACTOR);
        }
        if (pace === Pace.Normal) {
            return this.getCappedPauseOf(lastUnitDurationMs, PaceRules.NORMAL_FACTOR);
        }

        return 0;
    }

    private getCappedPauseOf(lastUnitDurationMs: number, factor: number): number {
        return Math.min(Math.round(lastUnitDurationMs * factor), PaceRules.MAX_PAUSE_MS);
    }

    private getRecordingDecisionOf(state: DeviceState): PaceDecision {
        if (state.isThermalLightOrWorse()) {
            return new PaceDecision(Pace.Paused, RefusedReason.ThermalLightOrWorse);
        }
        // The recording must hold through the session: on a low battery the
        // duty pipeline pauses regardless of the Gentle setting. Charging
        // clears the reserve and the thermal rules apply alone.
        if (state.isOnBatteryBelow(PaceRules.BATTERY_RESERVED_FOR_RECORDING_LEVEL)) {
            return new PaceDecision(Pace.Paused, RefusedReason.BatteryReservedForRecording);
        }
        if (!this.settings.isGentleDuringRecordingEnabled) {
            return new PaceDecision(Pace.Paused, RefusedReason.GentleDuringRecordingDisabled);
        }

        return this.getDowngradedDecisionOf(state, Pace.Gentle);
    }

    private getDutyDecisionOf(state: DeviceState): PaceDecision {
        const thermalDecision = this.getThermalDutyDecisionOf(state);
        if (thermalDecision.pace === Pace.Paused) {
            return thermalDecision;
        }
        if (state.isCharging) {
            // Full is the plugged, thermally nominal duty path: the strain
            // downgrade already turned a stressed Normal into Gentle, so it
            // never reaches Full.
            return thermalDecision.pace === Pace.Normal ? new PaceDecision(Pace.Full, null) : thermalDecision;
        }

        return this.getBatteryAdjustedDecisionOf(state, thermalDecision.pace);
    }

    private getThermalDutyDecisionOf(state: DeviceState): PaceDecision {
        if (state.thermalStatus === ThermalStatus.Nominal) {
            return this.getDowngradedDecisionOf(state, Pace.Normal);
        }
        if (state.thermalStatus === ThermalStatus.Light) {
            return this.getDowngradedDecisionOf(state, Pace.Gentle);
        }

        return new PaceDecision(Pace.Paused, RefusedReason.ThermalModerateOrWorse);
    }

    /** On battery: one level down between the downgrade and the low level,
     * Paused under the low level; an unknown level never adjusts. A battery
     * pause carries the battery reason, never a thermal one. */
    private getBatteryAdjustedDecisionOf(state: DeviceState, pace: Pace): PaceDecision {
        if (state.isOnBatteryBelow(PaceRules.BATTERY_LOW_LEVEL)) {
            return new PaceDecision(Pace.Paused, RefusedReason.BatteryLow);
        }
        if (state.isOnBatteryBelow(PaceRules.BATTERY_DOWNGRADE_LEVEL)) {
            return PaceRules.downgradeOneLevelDecision(pace);
        }

        return new PaceDecision(pace, null);
    }

    /** One level down (Normal -> Gentle -> Paused) when the headroom rises
     * past the downgrade threshold or the power saver is on: slow before the
     * next level is crossed. A strain that pauses carries its own reason -
     * the headroom or the power saver, never a thermal or battery level. */
    private getDowngradedDecisionOf(state: DeviceState, pace: Pace): PaceDecision {
        if (!this.isStrained(state)) {
            return new PaceDecision(pace, null);
        }
        if (pace === Pace.Normal) {
            return new PaceDecision(Pace.Gentle, null);
        }

        return new PaceDecision(Pace.Paused, PaceRules.getStrainReasonOf(state));
    }

    private isStrained(state: DeviceState): boolean {
        return state.hasThermalHeadroomAbove(PaceRules.HEADROOM_DOWNGRADE_THRESHOLD) || state.isPowerSaverActive;
    }

    private static getStrainReasonOf(state: DeviceState): RefusedReason {
        return state.hasThermalHeadroomAbove(PaceRules.HEADROOM_DOWNGRADE_THRESHOLD)
            ? RefusedReason.ThermalHeadroomStrained
            : RefusedReason.PowerSaverActive;
    }

    /** One battery level down: Normal -> Gentle stays runnable, Gentle ->
     * Paused carries the battery reason. */
    private static downgradeOneLevelDecision(pace: Pace): PaceDecision {
        if (pace === Pace.Normal) {
            return new PaceDecision(Pace.Gentle, null);
        }

        return new PaceDecision(Pace.Paused, RefusedReason.BatteryLow);
    }
}
