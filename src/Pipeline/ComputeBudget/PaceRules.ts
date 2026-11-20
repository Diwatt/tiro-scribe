import { Container } from '@/Core/Container';
import type { DeviceState } from '../DeviceState/DeviceState';
import { ThermalStatus } from '../DeviceState/ThermalStatus';
import { ExecutionMode } from '@/Entity/ExecutionMode';
import { DeferredReason, RefusedReason } from './Data/BudgetAnswer';
import { Pace } from './Data/Pace';
import { PaceDecision, PaceWaitCause } from './Data/PaceDecision';
import { PaceSettings } from './Data/PaceSettings';

/**
 * PaceRules - the decision table from the phone state to a pace (docs/
 * plan-pipeline-live-differe.md § 4). Outside a recording the thermal level
 * sets the base pace; during a recording only Gentle (opt-in, measured
 * activation criterion) or a pause is allowed. A thermal headroom rising past
 * the downgrade threshold (Android API 31+, 0 = cool, 1.0 = the SEVERE
 * threshold) or an active power saver downgrades one level before the next
 * level is crossed. Charging with a nominal thermal reaches Full - the only
 * Full path of the duty pipeline; on battery the level adjusts the thermal
 * pace (one level down under the downgrade level, a charger wait under the
 * low level; an unknown level never adjusts). During a recording a battery
 * under the reserved level holds the pipeline on the charger - the recording
 * must hold through the session. Device strain (thermal, battery, power
 * saver) waits, it never refuses: the charger or the cooling delay lifts it.
 * Only a recording in progress refuses - its end wakes the queue. The now
 * mode ignores the budget but still respects Severe-or-worse and the
 * recording priority. The factors and the battery thresholds are tuned
 * by the device proof protocol, not by hand.
 */
export class PaceRules {
    public static readonly GENTLE_FACTOR = 1.0;
    public static readonly NORMAL_FACTOR = 0.1;
    public static readonly MAX_PAUSE_MS = 30000;
    public static readonly HEADROOM_DOWNGRADE_THRESHOLD = 0.35;
    // TO CALIBRATE: battery thresholds (level 0-1 via expo-battery) - the
    // device proof pass measures the drain per window per pace to tune them.
    public static readonly BATTERY_DOWNGRADE_LEVEL = 0.5;
    public static readonly BATTERY_RESERVED_FOR_RECORDING_LEVEL = 0.5;
    public static readonly BATTERY_LOW_LEVEL = 0.2;
    public static readonly BATTERY_CRITICAL_LEVEL = 0.1;

    public constructor(private readonly settings: PaceSettings) {}

    /** The single pace decision with its reason: the pace rules first, then
     * the execution mode rules on a runnable pace - a Now item skips the duty
     * cycle but never bypasses everything, a Live item outside a recording
     * waits for the next session, an OnCharge item waits for the charger. The
     * branch that pauses names its own reason - the budget reads the decision
     * and never re-derives a refusal. */
    public determinePace(state: DeviceState, mode: ExecutionMode): PaceDecision {
        if (mode === ExecutionMode.Now) {
            return this.getNowDecisionOf(state);
        }
        const decision = this.getPaceOf(state);
        if (!decision.isRun()) {
            return decision;
        }
        if (mode === ExecutionMode.Live && !state.isRecordingInProgress) {
            return PaceDecision.wait(DeferredReason.WaitingForRecording, PaceWaitCause.Recording);
        }
        if (mode === ExecutionMode.OnCharge && !state.isCharging) {
            return PaceDecision.wait(DeferredReason.ChargingRequired, PaceWaitCause.Charging);
        }

        return decision;
    }

    /** Duty cycle: the pause after a unit is that unit's duration times the
     * pace factor (Gentle 1.0 means half of the time active), capped at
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

    /** The now decision of an explicit user demand: the pace and the owed
     * pause are skipped but the unit never bypasses everything (plan § 4) -
     * a strained device waits, a running recording refuses (a user demand
     * must not kill the phone). Full carries no duty pause, so a granted
     * now unit never waits. */
    private getNowDecisionOf(state: DeviceState): PaceDecision {
        if (state.isThermalSevereOrWorse()) {
            return PaceDecision.wait(DeferredReason.ThermalSevereOrWorse, PaceWaitCause.Cooling);
        }
        if (state.isRecordingInProgress) {
            return PaceDecision.refuse(RefusedReason.RecordingInProgress);
        }
        if (state.isOnBatteryBelow(PaceRules.BATTERY_CRITICAL_LEVEL)) {
            return PaceDecision.wait(DeferredReason.BatteryLow, PaceWaitCause.Charging);
        }

        return PaceDecision.run(Pace.Full);
    }

    private getPaceOf(state: DeviceState): PaceDecision {
        if (state.isThermalSevereOrWorse()) {
            return PaceDecision.wait(DeferredReason.ThermalSevereOrWorse, PaceWaitCause.Cooling);
        }
        if (state.isRecordingInProgress) {
            return this.getPaceWhileRecording(state);
        }

        return this.getPaceWhileIdle(state);
    }

    private getCappedPauseOf(lastUnitDurationMs: number, factor: number): number {
        return Math.min(Math.round(lastUnitDurationMs * factor), PaceRules.MAX_PAUSE_MS);
    }

    private getPaceWhileRecording(state: DeviceState): PaceDecision {
        if (state.isThermalLightOrWorse()) {
            return PaceDecision.wait(DeferredReason.ThermalLightOrWorse, PaceWaitCause.Cooling);
        }
        // The recording must hold through the session: on a low battery the
        // duty pipeline holds on the charger regardless of the Gentle setting.
        // Charging clears the reserve and the thermal rules apply alone.
        if (state.isOnBatteryBelow(PaceRules.BATTERY_RESERVED_FOR_RECORDING_LEVEL)) {
            return PaceDecision.wait(DeferredReason.BatteryReservedForRecording, PaceWaitCause.Charging);
        }
        if (!this.settings.isGentleDuringRecordingEnabled) {
            return PaceDecision.refuse(RefusedReason.GentleDuringRecordingDisabled);
        }

        return this.getStrainedDecisionOf(state, Pace.Gentle);
    }

    private getPaceWhileIdle(state: DeviceState): PaceDecision {
        const thermalDecision = this.getThermalPaceWhileIdle(state);
        if (thermalDecision.isWait()) {
            return thermalDecision;
        }
        if (state.isCharging) {
            // Full is the plugged, thermally nominal duty path: the strain
            // downgrade already turned a stressed Normal into Gentle, so it
            // never reaches Full.
            return thermalDecision.getPace() === Pace.Normal ? PaceDecision.run(Pace.Full) : thermalDecision;
        }

        return this.getBatteryLimitedDecisionOf(state, thermalDecision.getPace());
    }

    private getThermalPaceWhileIdle(state: DeviceState): PaceDecision {
        if (state.thermalStatus === ThermalStatus.Nominal) {
            return this.getStrainedDecisionOf(state, Pace.Normal);
        }
        if (state.thermalStatus === ThermalStatus.Light) {
            return this.getStrainedDecisionOf(state, Pace.Gentle);
        }

        return PaceDecision.wait(DeferredReason.ThermalModerateOrWorse, PaceWaitCause.Cooling);
    }

    /** On battery: one level down between the downgrade and the low level,
     * a charger wait under the low level; an unknown level never adjusts. A
     * battery hold carries the battery reason on the charger cause - the
     * charger lifts it, never a cooling delay. */
    private getBatteryLimitedDecisionOf(state: DeviceState, pace: Pace): PaceDecision {
        if (state.isOnBatteryBelow(PaceRules.BATTERY_LOW_LEVEL)) {
            return PaceDecision.wait(DeferredReason.BatteryLow, PaceWaitCause.Charging);
        }
        if (state.isOnBatteryBelow(PaceRules.BATTERY_DOWNGRADE_LEVEL)) {
            const slowedPace = PaceRules.getOneLevelDown(pace);
            if (slowedPace === Pace.Paused) {
                return PaceDecision.wait(DeferredReason.BatteryLow, PaceWaitCause.Charging);
            }

            return PaceDecision.run(slowedPace);
        }

        return PaceDecision.run(pace);
    }

    /** One level down (Normal -> Gentle -> Paused) when the headroom rises
     * past the downgrade threshold or the power saver is on: slow before the
     * next level is crossed. A strain that reaches Paused waits on its own
     * cause - the headroom or the power saver, never a thermal or battery
     * level. */
    private getStrainedDecisionOf(state: DeviceState, pace: Pace): PaceDecision {
        if (!this.isStrained(state)) {
            return PaceDecision.run(pace);
        }

        return PaceRules.getSlowedDownDecision(PaceRules.getOneLevelDown(pace), PaceRules.getStrainReasonOf(state));
    }

    private isStrained(state: DeviceState): boolean {
        return state.hasThermalHeadroomAbove(PaceRules.HEADROOM_DOWNGRADE_THRESHOLD) || state.isPowerSaverActive;
    }

    private static getStrainReasonOf(state: DeviceState): DeferredReason {
        return state.hasThermalHeadroomAbove(PaceRules.HEADROOM_DOWNGRADE_THRESHOLD)
            ? DeferredReason.ThermalHeadroomStrained
            : DeferredReason.PowerSaverActive;
    }

    /** The single one-level slow-down: Normal -> Gentle, Gentle -> Paused. */
    private static getOneLevelDown(pace: Pace): Pace {
        return pace === Pace.Normal ? Pace.Gentle : Pace.Paused;
    }

    /** A slowed-down pace stays runnable on Gentle; reaching Paused waits on
     * the caller's strain cause until the device cools down. */
    private static getSlowedDownDecision(slowedPace: Pace, reason: DeferredReason): PaceDecision {
        return slowedPace === Pace.Paused ? PaceDecision.wait(reason, PaceWaitCause.Cooling) : PaceDecision.run(slowedPace);
    }
}

Container.register(PaceRules, () => new PaceRules(Container.get(PaceSettings)));
