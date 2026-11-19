import type { DeviceState } from '../DeviceState/DeviceState';
import { ThermalStatus } from '../DeviceState/ThermalStatus';
import { RefusedReason } from './Data/BudgetAnswer';
import { Pace } from './Data/Pace';
import { PaceChoice } from './Data/PaceChoice';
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

    /** The single pace decision with its refusal reason: the budget reads
     * the choice and never re-derives a refusal. */
    public determinePace(state: DeviceState): PaceChoice {
        const pacing = this.getPacingOf(state);
        if (pacing !== Pace.Paused) {
            return PaceChoice.create(pacing, null);
        }

        return PaceChoice.create(pacing, this.getRefusalReasonOf(state));
    }

    /** The refusal reason of a Paused pacing; a non-paused pacing carries
     * no reason. The thermal rules come first, the battery rules after. */
    private getRefusalReasonOf(state: DeviceState): RefusedReason {
        if (state.isThermalSevereOrWorse()) {
            return RefusedReason.ThermalSevereOrWorse;
        }
        if (state.isRecordingInProgress) {
            if (state.isThermalLightOrWorse()) {
                return RefusedReason.ThermalLightOrWorse;
            }
            if (state.isOnBatteryBelow(PaceRules.BATTERY_RESERVED_FOR_RECORDING_LEVEL)) {
                return RefusedReason.BatteryReservedForRecording;
            }

            return RefusedReason.GentleDuringRecordingDisabled;
        }
        if (state.isOnBatteryBelow(PaceRules.BATTERY_LOW_LEVEL)) {
            return RefusedReason.BatteryLow;
        }

        return RefusedReason.ThermalModerateOrWorse;
    }

    private getPacingOf(state: DeviceState): Pace {
        if (state.isThermalSevereOrWorse()) {
            return Pace.Paused;
        }
        if (state.isRecordingInProgress) {
            return this.getRecordingPacingOf(state);
        }

        return this.getDutyPacingOf(state);
    }

    /** Duty cycle: the pause after a unit is that unit's duration times the
     * pacing factor (Gentle 1.0 means half of the time active), capped at
     * MAX_PAUSE_MS. Full and Paused never wait (the scheduler stops the queue
     * before asking a Paused pause). */
    public getPauseAfter(pacing: Pace, lastUnitDurationMs: number): number {
        if (pacing === Pace.Gentle) {
            return this.getCappedPauseOf(lastUnitDurationMs, PaceRules.GENTLE_FACTOR);
        }
        if (pacing === Pace.Normal) {
            return this.getCappedPauseOf(lastUnitDurationMs, PaceRules.NORMAL_FACTOR);
        }

        return 0;
    }

    private getCappedPauseOf(lastUnitDurationMs: number, factor: number): number {
        return Math.min(Math.round(lastUnitDurationMs * factor), PaceRules.MAX_PAUSE_MS);
    }

    private getRecordingPacingOf(state: DeviceState): Pace {
        if (state.isThermalLightOrWorse()) {
            return Pace.Paused;
        }
        // The recording must hold through the session: on a low battery the
        // duty pipeline pauses regardless of the Gentle setting. Charging
        // clears the reserve and the thermal rules apply alone.
        if (state.isOnBatteryBelow(PaceRules.BATTERY_RESERVED_FOR_RECORDING_LEVEL)) {
            return Pace.Paused;
        }
        if (!this.settings.isGentleDuringRecordingEnabled) {
            return Pace.Paused;
        }

        return this.getDowngradedPacingOf(state, Pace.Gentle);
    }

    private getDutyPacingOf(state: DeviceState): Pace {
        const thermalPacing = this.getThermalDutyPacingOf(state);
        if (thermalPacing === Pace.Paused) {
            return thermalPacing;
        }
        if (state.isCharging) {
            // Full is the plugged, thermally nominal duty path: the strain
            // downgrade already turned a stressed Normal into Gentle, so it
            // never reaches Full.
            return thermalPacing === Pace.Normal ? Pace.Full : thermalPacing;
        }

        return this.getBatteryAdjustedPacingOf(state, thermalPacing);
    }

    private getThermalDutyPacingOf(state: DeviceState): Pace {
        if (state.thermalStatus === ThermalStatus.Nominal) {
            return this.getDowngradedPacingOf(state, Pace.Normal);
        }
        if (state.thermalStatus === ThermalStatus.Light) {
            return this.getDowngradedPacingOf(state, Pace.Gentle);
        }

        return Pace.Paused;
    }

    /** On battery: one level down between the downgrade and the low level,
     * Paused under the low level; an unknown level never adjusts. */
    private getBatteryAdjustedPacingOf(state: DeviceState, pacing: Pace): Pace {
        if (state.isOnBatteryBelow(PaceRules.BATTERY_LOW_LEVEL)) {
            return Pace.Paused;
        }
        if (state.isOnBatteryBelow(PaceRules.BATTERY_DOWNGRADE_LEVEL)) {
            return PaceRules.downgradeOneLevel(pacing);
        }

        return pacing;
    }

    /** One level down (Normal -> Gentle -> Paused) when the headroom rises
     * past the downgrade threshold or the power saver is on: slow before the
     * next level is crossed. */
    private static downgradeOneLevel(pacing: Pace): Pace {
        if (pacing === Pace.Normal) {
            return Pace.Gentle;
        }

        return Pace.Paused;
    }

    private getDowngradedPacingOf(state: DeviceState, pacing: Pace): Pace {
        const isStrained =
            state.hasThermalHeadroomAbove(PaceRules.HEADROOM_DOWNGRADE_THRESHOLD) || state.isPowerSaverActive;
        if (!isStrained) {
            return pacing;
        }
        if (pacing === Pace.Normal) {
            return Pace.Gentle;
        }

        return Pace.Paused;
    }
}
