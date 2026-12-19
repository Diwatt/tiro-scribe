/**
 * PacePolicy tests: one test per decision-table row (docs/plan-pipeline-live-
 * differe.md § 4) — thermal levels outside and during a recording, the Gentle
 * opt-in during a recording, the one-level downgrade once the headroom passes
 * the downgrade threshold or under power saver, the charging and battery
 * rows, the wait reason and cause carried by each held choice, and the
 * refusal kept for the recording rows. The pause arithmetic lives in
 * DutyCyclePauseCalculator, the strain overlay in DeviceStrainMonitor.
 */

import {
    DeviceState,
    ThermalStatus,
    PaceSettings,
    PacePolicy,
    Pace,
    WaitReason,
    RefusedReason,
    ResumeCondition,
    DutyCyclePauseCalculator,
    DeviceStrainMonitor,
} from '@/Pipeline';
import { ExecutionMode } from '@/Entity/ExecutionMode';
import { nominalState } from './ThrottleTestHarness';
import { GrantedPace } from '@/Pipeline/Throttle/Value/GrantedPace';
import { Verdict } from '@/Pipeline/Throttle/Value/Verdict';

const policyWith = (isGentleDuringRecordingEnabled: boolean): PacePolicy =>
    new PacePolicy(new PaceSettings(isGentleDuringRecordingEnabled), new DutyCyclePauseCalculator(), new DeviceStrainMonitor());

const stateOf = (
    thermalStatus: ThermalStatus,
    headroom: number | null,
    isRecordingInProgress: boolean,
    isCharging: boolean,
    isPowerSaverActive: boolean,
    batteryLevel: number | null,
    isThermalHeadroomMeasured = false,
): DeviceState =>
    new DeviceState(
        thermalStatus,
        headroom,
        isThermalHeadroomMeasured,
        isRecordingInProgress,
        isCharging,
        isPowerSaverActive,
        batteryLevel,
        null,
    );

describe('PacePolicy', () => {
    describe('outside a recording, thermal', () => {
        it('waits on critical thermal (cooling)', () => {
            const choice = policyWith(false).determinePace(stateOf(ThermalStatus.Critical, null, false, false, false, null), ExecutionMode.Background);

            expect(choice.verdict).toBe(Verdict.Waiting);
            expect(choice).toMatchObject({ verdict: Verdict.Waiting, reason: WaitReason.ThermalSevereOrWorse });
            expect(choice).toMatchObject({ resumeWhen: ResumeCondition.DeviceCooled });
        });

        it('waits on shutdown thermal (cooling)', () => {
            const choice = policyWith(false).determinePace(stateOf(ThermalStatus.Shutdown, null, false, false, false, null), ExecutionMode.Background);

            expect(choice.verdict).toBe(Verdict.Waiting);
            expect(choice).toMatchObject({ verdict: Verdict.Waiting, reason: WaitReason.ThermalSevereOrWorse });
            expect(choice).toMatchObject({ resumeWhen: ResumeCondition.DeviceCooled });
        });

        it('waits on severe thermal (cooling)', () => {
            const choice = policyWith(false).determinePace(stateOf(ThermalStatus.Severe, null, false, false, false, null), ExecutionMode.Background);

            expect(choice.verdict).toBe(Verdict.Waiting);
            expect(choice).toMatchObject({ verdict: Verdict.Waiting, reason: WaitReason.ThermalSevereOrWorse });
            expect(choice).toMatchObject({ resumeWhen: ResumeCondition.DeviceCooled });
        });

        it('runs gentle on moderate thermal when idle', () => {
            expect(policyWith(false).determinePace(stateOf(ThermalStatus.Moderate, null, false, false, false, null), ExecutionMode.Background)).toEqual(new GrantedPace(Pace.Gentle));
        });

        it('runs normal on light thermal', () => {
            expect(policyWith(false).determinePace(stateOf(ThermalStatus.Light, null, false, false, false, null), ExecutionMode.Background)).toEqual(new GrantedPace(Pace.Normal));
        });

        it('runs normal on nominal thermal', () => {
            expect(policyWith(false).determinePace(stateOf(ThermalStatus.Nominal, null, false, false, false, null), ExecutionMode.Background)).toEqual(new GrantedPace(Pace.Normal));
        });
    });

    describe('outside a recording, charging', () => {
        it('reaches Full when charging on a nominal thermal (the only duty Full path)', () => {
            expect(policyWith(false).determinePace(stateOf(ThermalStatus.Nominal, null, false, true, false, null), ExecutionMode.Background)).toEqual(new GrantedPace(Pace.Full));
        });

        it('runs normal on a light thermal when charging, never Full', () => {
            expect(policyWith(false).determinePace(stateOf(ThermalStatus.Light, null, false, true, false, null), ExecutionMode.Background)).toEqual(new GrantedPace(Pace.Normal));
        });

        it('downgrades the light charging normal to gentle under power saver', () => {
            expect(policyWith(false).determinePace(stateOf(ThermalStatus.Light, null, false, true, true, null), ExecutionMode.Background)).toEqual(new GrantedPace(Pace.Gentle));
        });

        it('downgrades the light charging normal to gentle past the measured headroom threshold', () => {
            expect(
                policyWith(false).determinePace(stateOf(ThermalStatus.Light, 0.9, false, true, false, null, true), ExecutionMode.Background),
            ).toEqual(new GrantedPace(Pace.Gentle));
        });

        it('runs normal on a moderate thermal when charging, never Full', () => {
            expect(policyWith(false).determinePace(stateOf(ThermalStatus.Moderate, null, false, true, false, null), ExecutionMode.Background)).toEqual(new GrantedPace(Pace.Normal));
        });

        it('downgrades the moderate charging normal to gentle under power saver', () => {
            expect(policyWith(false).determinePace(stateOf(ThermalStatus.Moderate, null, false, true, true, null), ExecutionMode.Background)).toEqual(new GrantedPace(Pace.Gentle));
        });

        it('downgrades the moderate charging normal to gentle past the measured headroom threshold', () => {
            expect(
                policyWith(false).determinePace(stateOf(ThermalStatus.Moderate, 0.9, false, true, false, null, true), ExecutionMode.Background),
            ).toEqual(new GrantedPace(Pace.Gentle));
        });

        it('never grants a faster pace on a warmer plateau, charging or on battery', () => {
            const rankOf = (choice: ReturnType<PacePolicy['determinePace']>): number => {
                if (choice.verdict !== Verdict.Granted) {
                    return 0;
                }

                return { [Pace.Full]: 3, [Pace.Normal]: 2, [Pace.Gentle]: 1, [Pace.Paused]: 0 }[choice.pace];
            };
            const plateaus = [ThermalStatus.Nominal, ThermalStatus.Light, ThermalStatus.Moderate, ThermalStatus.Severe];
            for (const isCharging of [true, false]) {
                for (const batteryLevel of isCharging ? [null] : [0.8, 0.35]) {
                    const ranks = plateaus.map((thermalStatus) =>
                        rankOf(
                            policyWith(false).determinePace(
                                stateOf(thermalStatus, null, false, isCharging, false, batteryLevel),
                                ExecutionMode.Background,
                            ),
                        ),
                    );
                    for (let index = 1; index < ranks.length; index++) {
                        expect(ranks[index] ?? 0).toBeLessThanOrEqual(ranks[index - 1] ?? 0);
                    }
                }
            }
        });

        it('does not reach Full when charging on a nominal thermal past the headroom threshold', () => {
            expect(
                policyWith(false)
                    .determinePace(stateOf(ThermalStatus.Nominal, 0.9, false, true, false, null, true), ExecutionMode.Background)
                    ,
            ).toEqual(new GrantedPace(Pace.Gentle));
        });

        it('ignores the battery level while charging even near empty', () => {
            expect(policyWith(false).determinePace(stateOf(ThermalStatus.Nominal, null, false, true, false, 0.05), ExecutionMode.Background)).toEqual(new GrantedPace(Pace.Full));
        });
    });

    describe('outside a recording, battery level', () => {
        it('keeps the pace above the downgrade level', () => {
            expect(policyWith(false).determinePace(stateOf(ThermalStatus.Nominal, null, false, false, false, 0.8), ExecutionMode.Background)).toEqual(new GrantedPace(Pace.Normal));
        });

        it('caps at Gentle between the downgrade and the low level', () => {
            expect(policyWith(false).determinePace(stateOf(ThermalStatus.Nominal, null, false, false, false, 0.35), ExecutionMode.Background)).toEqual(new GrantedPace(Pace.Gentle));
        });

        it('caps a light thermal at Gentle between the downgrade and the low level, without waiting for the charger', () => {
            // a charger wait there would never see the phone cool: the band caps, it never holds
            const choice = policyWith(false).determinePace(stateOf(ThermalStatus.Light, null, false, false, false, 0.35), ExecutionMode.Background);

            expect(choice.verdict).toBe(Verdict.Granted);
            expect(choice).toEqual(new GrantedPace(Pace.Gentle));
        });

        it('caps a strained nominal at Gentle between the downgrade and the low level', () => {
            // the measured headroom engages the strain: Normal becomes Gentle, the band caps nothing more
            const choice = policyWith(false).determinePace(stateOf(ThermalStatus.Nominal, 0.9, false, false, false, 0.45, true), ExecutionMode.Background);

            expect(choice.verdict).toBe(Verdict.Granted);
            expect(choice).toEqual(new GrantedPace(Pace.Gentle));
        });

        it('grants gentle on a moderate thermal at 45 % battery, never a charger hold', () => {
            const choice = policyWith(false).determinePace(stateOf(ThermalStatus.Moderate, null, false, false, false, 0.45), ExecutionMode.Background);

            expect(choice.verdict).toBe(Verdict.Granted);
            expect(choice).toEqual(new GrantedPace(Pace.Gentle));
        });

        it('downgrades a light normal to gentle under power saver on a 45 % battery, without waiting', () => {
            const choice = policyWith(false).determinePace(stateOf(ThermalStatus.Light, null, false, false, true, 0.45), ExecutionMode.Background);

            expect(choice.verdict).toBe(Verdict.Granted);
            expect(choice).toEqual(new GrantedPace(Pace.Gentle));
        });

        it('holds on the charger under the low level', () => {
            const choice = policyWith(false).determinePace(stateOf(ThermalStatus.Nominal, null, false, false, false, 0.1), ExecutionMode.Background);

            expect(choice.verdict).toBe(Verdict.Waiting);
            expect(choice).toMatchObject({ verdict: Verdict.Waiting, reason: WaitReason.BatteryLow });
            expect(choice).toMatchObject({ resumeWhen: ResumeCondition.ChargerConnected });
        });

        it('never adjusts on an unknown battery level', () => {
            expect(policyWith(false).determinePace(stateOf(ThermalStatus.Nominal, null, false, false, false, null), ExecutionMode.Background)).toEqual(new GrantedPace(Pace.Normal));
        });

        it('holds on the charger under the low level even on light thermal', () => {
            const choice = policyWith(false).determinePace(stateOf(ThermalStatus.Light, null, false, false, false, 0.1), ExecutionMode.Background);

            expect(choice.verdict).toBe(Verdict.Waiting);
            expect(choice).toMatchObject({ verdict: Verdict.Waiting, reason: WaitReason.BatteryLow });
            expect(choice).toMatchObject({ resumeWhen: ResumeCondition.ChargerConnected });
        });
    });

    describe('outside a recording, one-level downgrade', () => {
        it('downgrades normal to gentle past the headroom threshold (0.9)', () => {
            expect(policyWith(false).determinePace(stateOf(ThermalStatus.Nominal, 0.9, false, false, false, null, true), ExecutionMode.Background)).toEqual(new GrantedPace(Pace.Gentle));
        });

        it('never downgrades on an unmeasured headroom (an estimate is level-derived, the levels rule alone)', () => {
            expect(policyWith(false).determinePace(stateOf(ThermalStatus.Nominal, 0.9, false, false, false, null), ExecutionMode.Background)).toEqual(new GrantedPace(Pace.Normal));
        });

        it('keeps the pace well below the headroom threshold (0.1)', () => {
            expect(policyWith(false).determinePace(stateOf(ThermalStatus.Nominal, 0.1, false, false, false, null, true), ExecutionMode.Background)).toEqual(new GrantedPace(Pace.Normal));
        });

        it('holds on cooling when the downgrade reaches paused during a recording', () => {
            const choice = policyWith(true).determinePace(stateOf(ThermalStatus.Nominal, 0.9, true, false, false, null, true), ExecutionMode.Background);

            expect(choice.verdict).toBe(Verdict.Waiting);
            expect(choice).toMatchObject({ verdict: Verdict.Waiting, reason: WaitReason.ThermalHeadroomLow });
            expect(choice).toMatchObject({ resumeWhen: ResumeCondition.DeviceCooled });
        });

        it('downgrades normal to gentle under power saver', () => {
            expect(policyWith(false).determinePace(stateOf(ThermalStatus.Nominal, null, false, false, true, null), ExecutionMode.Background)).toEqual(new GrantedPace(Pace.Gentle));
        });

        it('downgrades a light normal to gentle under power saver, never a wait', () => {
            const choice = policyWith(false).determinePace(stateOf(ThermalStatus.Light, null, false, false, true, null), ExecutionMode.Background);

            expect(choice.verdict).toBe(Verdict.Granted);
            expect(choice).toEqual(new GrantedPace(Pace.Gentle));
        });
    });

    describe('during a recording', () => {
        it('refuses by default (the gentle setting ships disabled)', () => {
            const choice = policyWith(false).determinePace(stateOf(ThermalStatus.Nominal, null, true, false, false, null), ExecutionMode.Background);

            expect(choice.verdict).toBe(Verdict.Refused);
            expect(choice).toMatchObject({ verdict: Verdict.Refused, reason: RefusedReason.GentleDuringRecordingDisabled });
        });

        it('runs gentle on nominal thermal when the setting is enabled', () => {
            expect(policyWith(true).determinePace(stateOf(ThermalStatus.Nominal, null, true, false, false, null), ExecutionMode.Background)).toEqual(new GrantedPace(Pace.Gentle));
        });

        it('waits on moderate thermal during a recording even when the setting is enabled (cooling)', () => {
            const choice = policyWith(true).determinePace(stateOf(ThermalStatus.Moderate, null, true, false, false, null), ExecutionMode.Background);

            expect(choice.verdict).toBe(Verdict.Waiting);
            expect(choice).toMatchObject({ verdict: Verdict.Waiting, reason: WaitReason.ThermalLightOrWorse });
            expect(choice).toMatchObject({ resumeWhen: ResumeCondition.DeviceCooled });
        });

        it('waits on light thermal even when the setting is enabled (cooling)', () => {
            const choice = policyWith(true).determinePace(stateOf(ThermalStatus.Light, null, true, false, false, null), ExecutionMode.Background);

            expect(choice.verdict).toBe(Verdict.Waiting);
            expect(choice).toMatchObject({ verdict: Verdict.Waiting, reason: WaitReason.ThermalLightOrWorse });
            expect(choice).toMatchObject({ resumeWhen: ResumeCondition.DeviceCooled });
        });
    });

    describe('during a recording, battery reserve', () => {
        it('holds on the charger under the reserved level even with the gentle setting enabled', () => {
            const choice = policyWith(true).determinePace(stateOf(ThermalStatus.Nominal, null, true, false, false, 0.4), ExecutionMode.Background);

            expect(choice.verdict).toBe(Verdict.Waiting);
            expect(choice).toMatchObject({ verdict: Verdict.Waiting, reason: WaitReason.BatteryReservedForRecording });
            expect(choice).toMatchObject({ resumeWhen: ResumeCondition.ChargerConnected });
        });

        it('keeps the gentle pacing above the reserved level', () => {
            expect(policyWith(true).determinePace(stateOf(ThermalStatus.Nominal, null, true, false, false, 0.6), ExecutionMode.Background)).toEqual(new GrantedPace(Pace.Gentle));
        });

        it('ignores the reserve while charging', () => {
            expect(policyWith(true).determinePace(stateOf(ThermalStatus.Nominal, null, true, true, false, 0.1), ExecutionMode.Background)).toEqual(new GrantedPace(Pace.Gentle));
        });

        it('the thermal wait wins over the reserve (light thermal, low battery)', () => {
            const choice = policyWith(true).determinePace(stateOf(ThermalStatus.Light, null, true, false, false, 0.4), ExecutionMode.Background);

            expect(choice.verdict).toBe(Verdict.Waiting);
            expect(choice).toMatchObject({ verdict: Verdict.Waiting, reason: WaitReason.ThermalLightOrWorse });
            expect(choice).toMatchObject({ resumeWhen: ResumeCondition.DeviceCooled });
        });
    });

    describe('the wait reasons and the kept refusals', () => {
        it('a Severe-or-worse snapshot waits with its thermal reason (cooling)', () => {
            const choice = policyWith(true).determinePace(stateOf(ThermalStatus.Severe, null, false, false, false, null), ExecutionMode.Background);

            expect(choice.verdict).toBe(Verdict.Waiting);
            expect(choice).toMatchObject({ verdict: Verdict.Waiting, reason: WaitReason.ThermalSevereOrWorse });
            expect(choice).toMatchObject({ resumeWhen: ResumeCondition.DeviceCooled });
        });

        it('a recording with the Gentle setting off refuses with the setting reason', () => {
            const choice = policyWith(false).determinePace(stateOf(ThermalStatus.Nominal, null, true, false, false, null), ExecutionMode.Background);

            expect(choice.verdict).toBe(Verdict.Refused);
            expect(choice).toMatchObject({ verdict: Verdict.Refused, reason: RefusedReason.GentleDuringRecordingDisabled });
        });

        it('a recording under the reserved level waits on the charger with the battery reason', () => {
            const choice = policyWith(true).determinePace(stateOf(ThermalStatus.Nominal, null, true, false, false, 0.4), ExecutionMode.Background);

            expect(choice.verdict).toBe(Verdict.Waiting);
            expect(choice).toMatchObject({ verdict: Verdict.Waiting, reason: WaitReason.BatteryReservedForRecording });
            expect(choice).toMatchObject({ resumeWhen: ResumeCondition.ChargerConnected });
        });

        it('a recording on light thermal waits with its thermal reason even with a low battery', () => {
            const choice = policyWith(true).determinePace(stateOf(ThermalStatus.Light, null, true, false, false, 0.4), ExecutionMode.Background);

            expect(choice.verdict).toBe(Verdict.Waiting);
            expect(choice).toMatchObject({ verdict: Verdict.Waiting, reason: WaitReason.ThermalLightOrWorse });
            expect(choice).toMatchObject({ resumeWhen: ResumeCondition.DeviceCooled });
        });

        it('a duty snapshot under the low level waits on the charger with the battery reason', () => {
            const choice = policyWith(true).determinePace(stateOf(ThermalStatus.Nominal, null, false, false, false, 0.1), ExecutionMode.Background);

            expect(choice.verdict).toBe(Verdict.Waiting);
            expect(choice).toMatchObject({ verdict: Verdict.Waiting, reason: WaitReason.BatteryLow });
            expect(choice).toMatchObject({ resumeWhen: ResumeCondition.ChargerConnected });
        });

        it('a Moderate duty snapshot runs gentle instead of waiting', () => {
            expect(policyWith(true).determinePace(stateOf(ThermalStatus.Moderate, null, false, false, false, null), ExecutionMode.Background)).toEqual(new GrantedPace(Pace.Gentle));
        });

        it('a power-saver strain on a 30 % battery grants Gentle, never a charger hold', () => {
            // the power saver strains the nominal thermal to Gentle, and the band
            // between the two battery levels caps without holding: the old
            // charger wait there could never see the phone cool
            const choice = policyWith(false).determinePace(stateOf(ThermalStatus.Nominal, null, false, false, true, 0.3), ExecutionMode.Background);

            expect(choice.verdict).toBe(Verdict.Granted);
            expect(choice).toEqual(new GrantedPace(Pace.Gentle));
        });

        it('a gentle recording pace past the headroom threshold waits on cooling with the headroom reason, not the setting one', () => {
            // the gentle setting is enabled: the hold comes from the strained
            // headroom, not from a disabled setting
            const choice = policyWith(true).determinePace(stateOf(ThermalStatus.Nominal, 0.9, true, false, false, null, true), ExecutionMode.Background);

            expect(choice.verdict).toBe(Verdict.Waiting);
            expect(choice).toMatchObject({ verdict: Verdict.Waiting, reason: WaitReason.ThermalHeadroomLow });
            expect(choice).toMatchObject({ resumeWhen: ResumeCondition.DeviceCooled });
        });
    });

    describe('pause delegation', () => {
        it('delegates the duty-cycle pause to DutyCyclePauseCalculator', () => {
            expect(policyWith(false).getPauseAfter(Pace.Gentle, 20000, nominalState())).toBe(10000);
        });
    });
});
