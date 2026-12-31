import { Container } from '@/Core/Container';
import { ExecutionMode } from '@/Entity/Value/ExecutionMode';
import type { DeviceState } from '../../DeviceState/Value/DeviceState';
import { ThermalStatus } from '../../DeviceState/Value/ThermalStatus';
import { ResumeCondition } from '../Postponement/Value/ResumeCondition';
import { WaitReason } from '../Postponement/Value/WaitReason';
import { RefusedReason } from '../Value/RefusedReason';
import { Verdict } from '../Value/Verdict';
import { StrainSlowdown } from './StrainSlowdown';
import { GrantedPace } from './Value/GrantedPace';
import { Pace } from './Value/Pace';
import type { PaceDecision } from './Value/PaceDecision';
import { RefusedPace } from './Value/RefusedPace';
import { Ruling } from './Value/Ruling';
import { Preference } from './Value/Preference';
import type { StrainLatch } from './Value/StrainLatch';
import { WaitingPace } from './Value/WaitingPace';

/**
 * Policy - the decision table from the phone state to a pace
 * (docs/plan-pipeline-live-differe.md § 4). Device strain waits, only a
 * recording in progress refuses. The table itself is specified by Policy.test.ts.
 */
export class Policy {
    // TO CALIBRATE: battery thresholds (level 0-1 via expo-battery) - the
    // device proof pass measures the processing per segment per pace to tune them.
    // Above the low level no battery tier caps the pace: the adaptive cooldown
    // ratio adjuster's learned ratio (battery bucket) is the only battery signal.
    public static readonly BATTERY_RESERVED_FOR_RECORDING_LEVEL = 0.5;
    public static readonly BATTERY_LOW_LEVEL = 0.2;
    public static readonly BATTERY_CRITICAL_LEVEL = 0.1;

    public constructor(
        private readonly preference: Preference,
        private readonly strainSlowdown: StrainSlowdown,
    ) {}

    /** The pace policy first, then the execution mode rules on a granted pace. */
    public decide(state: DeviceState, mode: ExecutionMode, strainLatch: StrainLatch): Ruling {
        if (mode === ExecutionMode.Now) {
            return new Ruling(this.getNowDecision(state), strainLatch, true);
        }
        const ruling = this.getRuling(state, strainLatch);
        if (ruling.decision.verdict !== Verdict.Granted) {
            return ruling;
        }
        if (mode === ExecutionMode.Live && !state.isRecordingInProgress) {
            return new Ruling(
                new WaitingPace(WaitReason.WaitingForRecording, ResumeCondition.RecordingEnded),
                ruling.strainLatch,
            );
        }
        if (mode === ExecutionMode.OnCharge && !state.isCharging) {
            return new Ruling(
                new WaitingPace(WaitReason.ChargingRequired, ResumeCondition.ChargerConnected),
                ruling.strainLatch,
            );
        }

        return ruling;
    }

    /** The now decision of an explicit user demand: the cooldown debt is waived
     * but a strained device waits and a running recording refuses. */
    private getNowDecision(state: DeviceState): PaceDecision {
        if (state.isThermalSevereOrWorse()) {
            return new WaitingPace(WaitReason.ThermalSevereOrWorse, ResumeCondition.DeviceCooled);
        }
        if (state.isRecordingInProgress) {
            return new RefusedPace(RefusedReason.RecordingInProgress);
        }
        if (state.isOnBatteryBelow(Policy.BATTERY_CRITICAL_LEVEL)) {
            return new WaitingPace(WaitReason.BatteryLow, ResumeCondition.ChargerConnected);
        }

        return new GrantedPace(Pace.Full);
    }

    private getRuling(state: DeviceState, strainLatch: StrainLatch): Ruling {
        if (state.isThermalSevereOrWorse()) {
            return new Ruling(
                new WaitingPace(WaitReason.ThermalSevereOrWorse, ResumeCondition.DeviceCooled),
                strainLatch,
            );
        }
        if (state.isRecordingInProgress) {
            return this.getRulingWhileRecording(state, strainLatch);
        }

        return this.getRulingWhileIdle(state, strainLatch);
    }

    private getRulingWhileRecording(state: DeviceState, strainLatch: StrainLatch): Ruling {
        if (state.isThermalLightOrWorse()) {
            return new Ruling(
                new WaitingPace(WaitReason.ThermalLightOrWorse, ResumeCondition.DeviceCooled),
                strainLatch,
            );
        }
        // The recording must hold through the session: on a low battery the
        // pipeline holds on the charger regardless of the Gentle setting.
        // Charging clears the reserve and the thermal rules apply alone.
        if (state.isOnBatteryBelow(Policy.BATTERY_RESERVED_FOR_RECORDING_LEVEL)) {
            return new Ruling(
                new WaitingPace(WaitReason.BatteryReservedForRecording, ResumeCondition.ChargerConnected),
                strainLatch,
            );
        }
        if (!this.preference.isGentleDuringRecordingEnabled) {
            return new Ruling(new RefusedPace(RefusedReason.GentleDuringRecordingDisabled), strainLatch);
        }

        return this.strainSlowdown.apply(state, Pace.Gentle, strainLatch);
    }

    private getRulingWhileIdle(state: DeviceState, strainLatch: StrainLatch): Ruling {
        const thermalRuling = this.getThermalRulingWhileIdle(state, strainLatch);
        if (thermalRuling.decision.verdict !== Verdict.Granted) {
            return thermalRuling;
        }
        if (state.isCharging) {
            // Full is the plugged, thermally nominal cooldown path: the strain
            // downgrade already turned a stressed Normal into Gentle, so it
            // never reaches Full. A moderate charge plateau keeps its Normal
            // pace (10 % cooldown) instead of jumping to Full.
            const isFullDutyPath =
                state.thermalStatus === ThermalStatus.Nominal && thermalRuling.decision.pace === Pace.Normal;
            if (isFullDutyPath) {
                return new Ruling(new GrantedPace(Pace.Full), thermalRuling.strainLatch);
            }

            return thermalRuling;
        }

        return this.getBatteryCappedRuling(state, thermalRuling);
    }

    private getThermalRulingWhileIdle(state: DeviceState, strainLatch: StrainLatch): Ruling {
        if (state.thermalStatus === ThermalStatus.Nominal) {
            return this.strainSlowdown.apply(state, Pace.Normal, strainLatch);
        }
        if (state.thermalStatus === ThermalStatus.Light) {
            // Light is the first warm plateau: Normal cooldown (10 %) like
            // Moderate on charge, still downgraded by the strain slowdown;
            // the battery band caps it at Gentle on battery.
            return this.strainSlowdown.apply(state, Pace.Normal, strainLatch);
        }
        if (state.thermalStatus === ThermalStatus.Moderate) {
            // On charge the moderate level is the sustained plateau: Normal
            // cooldown (10 %) instead of Gentle (50 %), still downgraded by the
            // strain slowdown on a measured headroom or power saver.
            if (state.isCharging) {
                return this.strainSlowdown.apply(state, Pace.Normal, strainLatch);
            }

            return this.strainSlowdown.apply(state, Pace.Gentle, strainLatch);
        }
        if (state.thermalStatus === ThermalStatus.Unknown) {
            // Unknown thermal: never block on a guess, never run full either -
            // Gentle bounds the heating the reading could not measure.
            return this.strainSlowdown.apply(state, Pace.Gentle, strainLatch);
        }

        return new Ruling(new WaitingPace(WaitReason.ThermalSevereOrWorse, ResumeCondition.DeviceCooled), strainLatch);
    }

    /** On battery under the low level alone holds for the charger; above it
     * no battery tier caps the pace. An unknown level never adjusts. */
    private getBatteryCappedRuling(state: DeviceState, ruling: Ruling): Ruling {
        if (state.isOnBatteryBelow(Policy.BATTERY_LOW_LEVEL)) {
            return new Ruling(
                new WaitingPace(WaitReason.BatteryLow, ResumeCondition.ChargerConnected),
                ruling.strainLatch,
            );
        }

        return ruling;
    }
}

Container.register(Policy, () => new Policy(Container.get(Preference), Container.get(StrainSlowdown)));
