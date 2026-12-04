import { Container } from '@/Core/Container';
import { ExecutionMode } from '@/Entity/ExecutionMode';
import type { DeviceState } from '../DeviceState/DeviceState';
import { ThermalStatus } from '../DeviceState/ThermalStatus';
import { DutyCyclePauseCalculator } from './DutyCyclePauseCalculator';
import { RefusedReason, WaitReason } from './Data/JobAdmission';
import { Pace } from './Data/Pace';
import { PaceDecision } from './Data/PaceDecision';
import { ResumeCondition } from './Data/ResumeCondition';
import { PaceSettings } from './Data/PaceSettings';
import { DeviceStrainMonitor } from './DeviceStrainMonitor';

/**
 * PacePolicy - the decision table from the phone state to a pace (docs/
 * plan-pipeline-live-differe.md § 4). Outside a recording the thermal level
 * sets the base pace; during a recording only Gentle (opt-in, measured
 * activation criterion) or a pause is allowed. Charging with a nominal
 * thermal reaches Full - the only Full path of the duty pipeline; on battery
 * under the downgrade level the pace is capped at Gentle, and only under the
 * low level does the pipeline hold for the charger (an unknown level never
 * adjusts).
 * During a recording a battery under the reserved level holds the pipeline on
 * the charger - the recording must hold through the session. Device strain
 * (thermal, battery, power saver) waits, it never refuses: the charger, the
 * cooling probe or the power-saver re-check lifts it - the one-level strain
 * slow-down is DeviceStrainMonitor's. Only a recording in progress refuses -
 * its end wakes the queue. The now mode ignores the throttle but
 * still respects Severe-or-worse and the recording priority. The battery
 * thresholds are tuned by the device proof protocol, not by hand; the
 * duty-cycle pause arithmetic is DutyCyclePauseCalculator.
 */
export class PacePolicy {
    // TO CALIBRATE: battery thresholds (level 0-1 via expo-battery) - the
    // device proof pass measures the processing per segment per pace to tune them.
    public static readonly BATTERY_DOWNGRADE_LEVEL = 0.5;
    public static readonly BATTERY_RESERVED_FOR_RECORDING_LEVEL = 0.5;
    public static readonly BATTERY_LOW_LEVEL = 0.2;
    public static readonly BATTERY_CRITICAL_LEVEL = 0.1;

    public constructor(
        private readonly settings: PaceSettings,
        private readonly dutyCyclePause: DutyCyclePauseCalculator,
        private readonly strainMonitor: DeviceStrainMonitor,
    ) {}

    /** The single pace decision with its reason: the pace policy first, then
     * the execution mode rules on a runnable pace - a Now item skips the duty
     * cycle but never bypasses everything, a Live item outside a recording
     * waits for the next session, an OnCharge item waits for the charger. The
     * branch that pauses names its own reason - the throttle reads the decision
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
            return PaceDecision.waiting(WaitReason.WaitingForRecording, ResumeCondition.RecordingEnded);
        }
        if (mode === ExecutionMode.OnCharge && !state.isCharging) {
            return PaceDecision.waiting(WaitReason.ChargingRequired, ResumeCondition.ChargerConnected);
        }

        return decision;
    }

    /** Duty cycle: see DutyCyclePauseCalculator - Full and Paused never wait (the scheduler
     * stops the queue before asking a Paused pause). The post-job device state
     * feeds the cold test: a cold device owes no Normal pause, an unreadable
     * state (null) owes the full one. */
    public getPauseAfter(pace: Pace, lastJobDurationMs: number, state: DeviceState | null): number {
        return this.dutyCyclePause.getPauseAfter(pace, lastJobDurationMs, state);
    }

    /** The now decision of an explicit user demand: the pace and the pending
     * duty pause are skipped but the job never bypasses everything (plan § 4) -
     * a strained device waits, a running recording refuses (a user demand
     * must not kill the phone). Full carries no duty pause, so a granted
     * now job never waits. */
    private getNowDecisionOf(state: DeviceState): PaceDecision {
        if (state.isThermalSevereOrWorse()) {
            return PaceDecision.waiting(WaitReason.ThermalSevereOrWorse, ResumeCondition.DeviceCooled);
        }
        if (state.isRecordingInProgress) {
            return PaceDecision.refused(RefusedReason.RecordingInProgress);
        }
        if (state.isOnBatteryBelow(PacePolicy.BATTERY_CRITICAL_LEVEL)) {
            return PaceDecision.waiting(WaitReason.BatteryLow, ResumeCondition.ChargerConnected);
        }

        return PaceDecision.granted(Pace.Full);
    }

    private getPaceOf(state: DeviceState): PaceDecision {
        if (state.isThermalSevereOrWorse()) {
            return PaceDecision.waiting(WaitReason.ThermalSevereOrWorse, ResumeCondition.DeviceCooled);
        }
        if (state.isRecordingInProgress) {
            return this.getPaceWhileRecording(state);
        }

        return this.getPaceWhileIdle(state);
    }

    private getPaceWhileRecording(state: DeviceState): PaceDecision {
        if (state.isThermalLightOrWorse()) {
            return PaceDecision.waiting(WaitReason.ThermalLightOrWorse, ResumeCondition.DeviceCooled);
        }
        // The recording must hold through the session: on a low battery the
        // duty pipeline holds on the charger regardless of the Gentle setting.
        // Charging clears the reserve and the thermal rules apply alone.
        if (state.isOnBatteryBelow(PacePolicy.BATTERY_RESERVED_FOR_RECORDING_LEVEL)) {
            return PaceDecision.waiting(WaitReason.BatteryReservedForRecording, ResumeCondition.ChargerConnected);
        }
        if (!this.settings.isGentleDuringRecordingEnabled) {
            return PaceDecision.refused(RefusedReason.GentleDuringRecordingDisabled);
        }

        return this.strainMonitor.applyTo(state, Pace.Gentle);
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

        return this.getBatteryCappedDecisionOf(state, thermalDecision);
    }

    private getThermalPaceWhileIdle(state: DeviceState): PaceDecision {
        if (state.thermalStatus === ThermalStatus.Nominal) {
            return this.strainMonitor.applyTo(state, Pace.Normal);
        }
        if (state.thermalStatus === ThermalStatus.Light) {
            return this.strainMonitor.applyTo(state, Pace.Gentle);
        }

        return PaceDecision.waiting(WaitReason.ThermalModerateOrWorse, ResumeCondition.DeviceCooled);
    }

    /** On battery: the band between the low and the downgrade level caps the
     * pace at Gentle and never waits - a Gentle grant stays, a thermal or
     * power-saver wait keeps its own resume condition, since a charger wait
     * there could never see the phone cool; under the low level alone the
     * pipeline holds for the charger. An unknown level never adjusts. */
    private getBatteryCappedDecisionOf(state: DeviceState, decision: PaceDecision): PaceDecision {
        if (state.isOnBatteryBelow(PacePolicy.BATTERY_LOW_LEVEL)) {
            return PaceDecision.waiting(WaitReason.BatteryLow, ResumeCondition.ChargerConnected);
        }
        if (
            state.isOnBatteryBelow(PacePolicy.BATTERY_DOWNGRADE_LEVEL) &&
            decision.isGranted() &&
            decision.getPace() === Pace.Normal
        ) {
            return PaceDecision.granted(Pace.Gentle);
        }

        return decision;
    }
}

Container.register(
    PacePolicy,
    () =>
        new PacePolicy(
            Container.get(PaceSettings),
            Container.get(DutyCyclePauseCalculator),
            Container.get(DeviceStrainMonitor),
        ),
);
