import { Container } from '@/Core/Container';
import { ExecutionMode } from '@/Entity/ExecutionMode';
import type { DeviceState } from '../DeviceState/Value/DeviceState';
import { ThermalStatus } from '../DeviceState/Value/ThermalStatus';
import { DeviceStrainMonitor } from './DeviceStrainMonitor';
import { DutyCyclePauseCalculator } from './DutyCyclePauseCalculator';
import { GrantedPace } from './Value/GrantedPace';
import { RefusedReason, WaitReason } from './Value/JobAdmission';
import { Pace } from './Value/Pace';
import type { PaceDecision } from './Value/PaceDecision';
import { PaceSettings } from './Value/PaceSettings';
import { RefusedPace } from './Value/RefusedPace';
import { ResumeCondition } from './Value/ResumeCondition';
import { Verdict } from './Value/Verdict';
import { WaitingPace } from './Value/WaitingPace';

/**
 * PacePolicy - the decision table from the phone state to a pace (docs/plan-pipeline-live-differe.md § 4).
 * Device strain waits, only a recording in progress refuses. The table itself is specified by PacePolicy.test.ts.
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

    /** The pace policy first, then the execution mode rules on a granted pace. */
    public determinePace(state: DeviceState, mode: ExecutionMode): PaceDecision {
        if (mode === ExecutionMode.Now) {
            return this.getNowDecisionOf(state);
        }
        const decision = this.getPaceOf(state);
        if (decision.verdict !== Verdict.Granted) {
            return decision;
        }
        if (mode === ExecutionMode.Live && !state.isRecordingInProgress) {
            return new WaitingPace(WaitReason.WaitingForRecording, ResumeCondition.RecordingEnded);
        }
        if (mode === ExecutionMode.OnCharge && !state.isCharging) {
            return new WaitingPace(WaitReason.ChargingRequired, ResumeCondition.ChargerConnected);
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
            return new WaitingPace(WaitReason.ThermalSevereOrWorse, ResumeCondition.DeviceCooled);
        }
        if (state.isRecordingInProgress) {
            return new RefusedPace(RefusedReason.RecordingInProgress);
        }
        if (state.isOnBatteryBelow(PacePolicy.BATTERY_CRITICAL_LEVEL)) {
            return new WaitingPace(WaitReason.BatteryLow, ResumeCondition.ChargerConnected);
        }

        return new GrantedPace(Pace.Full);
    }

    private getPaceOf(state: DeviceState): PaceDecision {
        if (state.isThermalSevereOrWorse()) {
            return new WaitingPace(WaitReason.ThermalSevereOrWorse, ResumeCondition.DeviceCooled);
        }
        if (state.isRecordingInProgress) {
            return this.getPaceWhileRecording(state);
        }

        return this.getPaceWhileIdle(state);
    }

    private getPaceWhileRecording(state: DeviceState): PaceDecision {
        if (state.isThermalLightOrWorse()) {
            return new WaitingPace(WaitReason.ThermalLightOrWorse, ResumeCondition.DeviceCooled);
        }
        // The recording must hold through the session: on a low battery the
        // duty pipeline holds on the charger regardless of the Gentle setting.
        // Charging clears the reserve and the thermal rules apply alone.
        if (state.isOnBatteryBelow(PacePolicy.BATTERY_RESERVED_FOR_RECORDING_LEVEL)) {
            return new WaitingPace(WaitReason.BatteryReservedForRecording, ResumeCondition.ChargerConnected);
        }
        if (!this.settings.isGentleDuringRecordingEnabled) {
            return new RefusedPace(RefusedReason.GentleDuringRecordingDisabled);
        }

        return this.strainMonitor.applyTo(state, Pace.Gentle);
    }

    private getPaceWhileIdle(state: DeviceState): PaceDecision {
        const thermalDecision = this.getThermalPaceWhileIdle(state);
        if (thermalDecision.verdict === Verdict.Waiting) {
            return thermalDecision;
        }
        if (state.isCharging) {
            // Full is the plugged, thermally nominal duty path: the strain
            // downgrade already turned a stressed Normal into Gentle, so it
            // never reaches Full. A moderate charge plateau keeps its Normal
            // pace (10 % duty pause) instead of jumping to Full.
            const isFullDutyPath = state.thermalStatus === ThermalStatus.Nominal && thermalDecision.pace === Pace.Normal;
            if (isFullDutyPath) {
                return new GrantedPace(Pace.Full);
            }

            return thermalDecision;
        }

        return this.getBatteryCappedDecisionOf(state, thermalDecision);
    }

    private getThermalPaceWhileIdle(state: DeviceState): GrantedPace | WaitingPace {
        if (state.thermalStatus === ThermalStatus.Nominal) {
            return this.strainMonitor.applyTo(state, Pace.Normal);
        }
        if (state.thermalStatus === ThermalStatus.Light) {
            // Light is the first warm plateau: Normal duty (10 %) like
            // Moderate on charge, still downgraded by the strain monitor;
            // the battery band caps it at Gentle on battery.
            return this.strainMonitor.applyTo(state, Pace.Normal);
        }
        if (state.thermalStatus === ThermalStatus.Moderate) {
            // On charge the moderate level is the sustained plateau: Normal
            // duty (10 %) instead of Gentle (50 %), still downgraded by the
            // strain monitor on a measured headroom or power saver.
            return state.isCharging ? this.strainMonitor.applyTo(state, Pace.Normal) : this.strainMonitor.applyTo(state, Pace.Gentle);
        }

        return new WaitingPace(WaitReason.ThermalSevereOrWorse, ResumeCondition.DeviceCooled);
    }

    /** On battery: the band between the low and the downgrade level caps the
     * pace at Gentle and never waits - a Gentle grant stays, a thermal or
     * power-saver wait keeps its own resume condition, since a charger wait
     * there could never see the phone cool; under the low level alone the
     * pipeline holds for the charger. An unknown level never adjusts. */
    private getBatteryCappedDecisionOf(state: DeviceState, decision: PaceDecision): PaceDecision {
        if (state.isOnBatteryBelow(PacePolicy.BATTERY_LOW_LEVEL)) {
            return new WaitingPace(WaitReason.BatteryLow, ResumeCondition.ChargerConnected);
        }
        if (
            state.isOnBatteryBelow(PacePolicy.BATTERY_DOWNGRADE_LEVEL) &&
            decision.verdict === Verdict.Granted &&
            decision.pace === Pace.Normal
        ) {
            return new GrantedPace(Pace.Gentle);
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
