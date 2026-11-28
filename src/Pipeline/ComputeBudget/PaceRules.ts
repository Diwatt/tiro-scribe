import { Container } from '@/Core/Container';
import { ExecutionMode } from '@/Entity/ExecutionMode';
import type { DeviceState } from '../DeviceState/DeviceState';
import { ThermalStatus } from '../DeviceState/ThermalStatus';
import { WaitReason, RefusedReason } from './Data/BudgetAnswer';
import { Pace } from './Data/Pace';
import { PaceDecision, WaitingFor } from './Data/PaceDecision';
import { PaceSettings } from './Data/PaceSettings';
import { CooldownPause } from './CooldownPause';
import { ThermalAndPowerSaverSlowdown } from './ThermalAndPowerSaverSlowdown';

/**
 * PaceRules - the decision table from the phone state to a pace (docs/
 * plan-pipeline-live-differe.md § 4). Outside a recording the thermal level
 * sets the base pace; during a recording only Gentle (opt-in, measured
 * activation criterion) or a pause is allowed. Charging with a nominal
 * thermal reaches Full - the only Full path of the duty pipeline; on battery
 * the level adjusts the thermal pace (one level down under the downgrade
 * level, a charger wait under the low level; an unknown level never adjusts).
 * During a recording a battery under the reserved level holds the pipeline on
 * the charger - the recording must hold through the session. Device strain
 * (thermal, battery, power saver) waits, it never refuses: the charger or the
 * cooling delay lifts it - the one-level strain overlay is ThermalAndPowerSaverSlowdown.
 * Only a recording in progress refuses - its end wakes the queue. The now
 * mode ignores the budget but still respects Severe-or-worse and the
 * recording priority. The battery thresholds are tuned by the device proof
 * protocol, not by hand; the duty-cycle pause arithmetic is CooldownPause.
 */
export class PaceRules {
    // TO CALIBRATE: battery thresholds (level 0-1 via expo-battery) - the
    // device proof pass measures the processing per segment per pace to tune them.
    public static readonly BATTERY_DOWNGRADE_LEVEL = 0.5;
    public static readonly BATTERY_RESERVED_FOR_RECORDING_LEVEL = 0.5;
    public static readonly BATTERY_LOW_LEVEL = 0.2;
    public static readonly BATTERY_CRITICAL_LEVEL = 0.1;

    public constructor(
        private readonly settings: PaceSettings,
        private readonly dutyPause: CooldownPause,
        private readonly strainDowngrade: ThermalAndPowerSaverSlowdown,
    ) {}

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
        if (!decision.isGranted()) {
            return decision;
        }
        if (mode === ExecutionMode.Live && !state.isRecordingInProgress) {
            return PaceDecision.waiting(WaitReason.WaitingForRecording, WaitingFor.RecordingEnd);
        }
        if (mode === ExecutionMode.OnCharge && !state.isCharging) {
            return PaceDecision.waiting(WaitReason.ChargingRequired, WaitingFor.Charging);
        }

        return decision;
    }

    /** Duty cycle: see CooldownPause - Full and Paused never wait (the scheduler
     * stops the queue before asking a Paused pause). */
    public getPauseAfter(pace: Pace, lastJobDurationMs: number): number {
        return this.dutyPause.getPauseAfter(pace, lastJobDurationMs);
    }

    /** The now decision of an explicit user demand: the pace and the pending
     * duty pause are skipped but the job never bypasses everything (plan § 4) -
     * a strained device waits, a running recording refuses (a user demand
     * must not kill the phone). Full carries no duty pause, so a granted
     * now job never waits. */
    private getNowDecisionOf(state: DeviceState): PaceDecision {
        if (state.isThermalSevereOrWorse()) {
            return PaceDecision.waiting(WaitReason.ThermalSevereOrWorse, WaitingFor.Cooling);
        }
        if (state.isRecordingInProgress) {
            return PaceDecision.refused(RefusedReason.RecordingInProgress);
        }
        if (state.isOnBatteryBelow(PaceRules.BATTERY_CRITICAL_LEVEL)) {
            return PaceDecision.waiting(WaitReason.BatteryLow, WaitingFor.Charging);
        }

        return PaceDecision.granted(Pace.Full);
    }

    private getPaceOf(state: DeviceState): PaceDecision {
        if (state.isThermalSevereOrWorse()) {
            return PaceDecision.waiting(WaitReason.ThermalSevereOrWorse, WaitingFor.Cooling);
        }
        if (state.isRecordingInProgress) {
            return this.getPaceWhileRecording(state);
        }

        return this.getPaceWhileIdle(state);
    }

    private getPaceWhileRecording(state: DeviceState): PaceDecision {
        if (state.isThermalLightOrWorse()) {
            return PaceDecision.waiting(WaitReason.ThermalLightOrWorse, WaitingFor.Cooling);
        }
        // The recording must hold through the session: on a low battery the
        // duty pipeline holds on the charger regardless of the Gentle setting.
        // Charging clears the reserve and the thermal rules apply alone.
        if (state.isOnBatteryBelow(PaceRules.BATTERY_RESERVED_FOR_RECORDING_LEVEL)) {
            return PaceDecision.waiting(WaitReason.BatteryReservedForRecording, WaitingFor.Charging);
        }
        if (!this.settings.isGentleDuringRecordingEnabled) {
            return PaceDecision.refused(RefusedReason.GentleDuringRecordingDisabled);
        }

        return this.strainDowngrade.applyTo(state, Pace.Gentle);
    }

    private getPaceWhileIdle(state: DeviceState): PaceDecision {
        const thermalDecision = this.getThermalPaceWhileIdle(state);
        if (thermalDecision.isWaiting()) {
            return thermalDecision;
        }
        if (state.isCharging) {
            // Full is the plugged, thermally nominal duty path: the strain
            // downgrade already turned a stressed Normal into Gentle, so it
            // never reaches Full.
            return thermalDecision.getPace() === Pace.Normal ? PaceDecision.granted(Pace.Full) : thermalDecision;
        }

        return this.getBatteryLimitedDecisionOf(state, thermalDecision.getPace());
    }

    private getThermalPaceWhileIdle(state: DeviceState): PaceDecision {
        if (state.thermalStatus === ThermalStatus.Nominal) {
            return this.strainDowngrade.applyTo(state, Pace.Normal);
        }
        if (state.thermalStatus === ThermalStatus.Light) {
            return this.strainDowngrade.applyTo(state, Pace.Gentle);
        }

        return PaceDecision.waiting(WaitReason.ThermalModerateOrWorse, WaitingFor.Cooling);
    }

    /** On battery: one level down between the downgrade and the low level,
     * a charger wait under the low level; an unknown level never adjusts. A
     * battery hold carries the battery reason on the charger cause - the
     * charger lifts it, never a cooling delay. */
    private getBatteryLimitedDecisionOf(state: DeviceState, pace: Pace): PaceDecision {
        if (state.isOnBatteryBelow(PaceRules.BATTERY_LOW_LEVEL)) {
            return PaceDecision.waiting(WaitReason.BatteryLow, WaitingFor.Charging);
        }
        if (state.isOnBatteryBelow(PaceRules.BATTERY_DOWNGRADE_LEVEL)) {
            return PaceDecision.slowedDown(pace, WaitReason.BatteryLow, WaitingFor.Charging);
        }

        return PaceDecision.granted(pace);
    }
}

Container.register(
    PaceRules,
    () => new PaceRules(Container.get(PaceSettings), Container.get(CooldownPause), Container.get(ThermalAndPowerSaverSlowdown)),
);
