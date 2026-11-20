/**
 * PaceRules tests: one test per decision-table row (docs/plan-pipeline-live-
 * differe.md § 4) — thermal levels outside and during a recording, the Gentle
 * opt-in during a recording, the one-level downgrade once the headroom passes
 * the downgrade threshold or under power saver, the charging and battery
 * rows, the wait reason and cause carried by each held choice, the refusal
 * kept for the recording rows, and the duty-cycle pause factors.
 */

import { DeviceState, ThermalStatus, PaceSettings, PaceRules, Pace, DeferredReason, RefusedReason, PaceWaitCause } from '@/Pipeline';
import { ExecutionMode } from '@/Entity/ExecutionMode';

const rulesWith = (isGentleDuringRecordingEnabled: boolean): PaceRules => new PaceRules(new PaceSettings(isGentleDuringRecordingEnabled));

const stateOf = (
    thermalStatus: ThermalStatus,
    headroom: number | null,
    isRecordingInProgress: boolean,
    isCharging: boolean,
    isPowerSaverActive: boolean,
    batteryLevel: number | null,
): DeviceState => new DeviceState(thermalStatus, headroom, isRecordingInProgress, isCharging, isPowerSaverActive, batteryLevel, null);

describe('PaceRules', () => {
    describe('outside a recording, thermal', () => {
        it('waits on critical thermal (cooling)', () => {
            const choice = rulesWith(false).determinePace(stateOf(ThermalStatus.Critical, null, false, false, false, null), ExecutionMode.Background);

            expect(choice.isWait()).toBe(true);
            expect(choice.readWaitReason()).toBe(DeferredReason.ThermalSevereOrWorse);
            expect(choice.waitCause).toBe(PaceWaitCause.Cooling);
        });

        it('waits on shutdown thermal (cooling)', () => {
            const choice = rulesWith(false).determinePace(stateOf(ThermalStatus.Shutdown, null, false, false, false, null), ExecutionMode.Background);

            expect(choice.isWait()).toBe(true);
            expect(choice.readWaitReason()).toBe(DeferredReason.ThermalSevereOrWorse);
            expect(choice.waitCause).toBe(PaceWaitCause.Cooling);
        });

        it('waits on severe thermal (cooling)', () => {
            const choice = rulesWith(false).determinePace(stateOf(ThermalStatus.Severe, null, false, false, false, null), ExecutionMode.Background);

            expect(choice.isWait()).toBe(true);
            expect(choice.readWaitReason()).toBe(DeferredReason.ThermalSevereOrWorse);
            expect(choice.waitCause).toBe(PaceWaitCause.Cooling);
        });

        it('waits on moderate thermal (cooling)', () => {
            const choice = rulesWith(false).determinePace(stateOf(ThermalStatus.Moderate, null, false, false, false, null), ExecutionMode.Background);

            expect(choice.isWait()).toBe(true);
            expect(choice.readWaitReason()).toBe(DeferredReason.ThermalModerateOrWorse);
            expect(choice.waitCause).toBe(PaceWaitCause.Cooling);
        });

        it('runs gentle on light thermal', () => {
            expect(rulesWith(false).determinePace(stateOf(ThermalStatus.Light, null, false, false, false, null), ExecutionMode.Background).getPace()).toBe(Pace.Gentle);
        });

        it('runs normal on nominal thermal', () => {
            expect(rulesWith(false).determinePace(stateOf(ThermalStatus.Nominal, null, false, false, false, null), ExecutionMode.Background).getPace()).toBe(Pace.Normal);
        });
    });

    describe('outside a recording, charging', () => {
        it('reaches Full when charging on a nominal thermal (the only duty Full path)', () => {
            expect(rulesWith(false).determinePace(stateOf(ThermalStatus.Nominal, null, false, true, false, null), ExecutionMode.Background).getPace()).toBe(Pace.Full);
        });

        it('never reaches Full on a light thermal even when charging', () => {
            expect(rulesWith(false).determinePace(stateOf(ThermalStatus.Light, null, false, true, false, null), ExecutionMode.Background).getPace()).toBe(Pace.Gentle);
        });

        it('waits on moderate thermal even when charging (cooling)', () => {
            const choice = rulesWith(false).determinePace(stateOf(ThermalStatus.Moderate, null, false, true, false, null), ExecutionMode.Background);

            expect(choice.isWait()).toBe(true);
            expect(choice.readWaitReason()).toBe(DeferredReason.ThermalModerateOrWorse);
            expect(choice.waitCause).toBe(PaceWaitCause.Cooling);
        });

        it('does not reach Full when charging on a nominal thermal past the headroom threshold', () => {
            expect(rulesWith(false).determinePace(stateOf(ThermalStatus.Nominal, 0.9, false, true, false, null), ExecutionMode.Background).getPace()).toBe(Pace.Gentle);
        });

        it('ignores the battery level while charging even near empty', () => {
            expect(rulesWith(false).determinePace(stateOf(ThermalStatus.Nominal, null, false, true, false, 0.05), ExecutionMode.Background).getPace()).toBe(Pace.Full);
        });
    });

    describe('outside a recording, battery level', () => {
        it('keeps the pacing above the downgrade level', () => {
            expect(rulesWith(false).determinePace(stateOf(ThermalStatus.Nominal, null, false, false, false, 0.8), ExecutionMode.Background).getPace()).toBe(Pace.Normal);
        });

        it('downgrades one level between the downgrade and the low level', () => {
            expect(rulesWith(false).determinePace(stateOf(ThermalStatus.Nominal, null, false, false, false, 0.35), ExecutionMode.Background).getPace()).toBe(Pace.Gentle);
        });

        it('holds on the charger when the downgrade reaches paused (light, 35 %)', () => {
            const choice = rulesWith(false).determinePace(stateOf(ThermalStatus.Light, null, false, false, false, 0.35), ExecutionMode.Background);

            expect(choice.isWait()).toBe(true);
            expect(choice.readWaitReason()).toBe(DeferredReason.BatteryLow);
            expect(choice.waitCause).toBe(PaceWaitCause.Charging);
        });

        it('holds on the charger under the low level', () => {
            const choice = rulesWith(false).determinePace(stateOf(ThermalStatus.Nominal, null, false, false, false, 0.1), ExecutionMode.Background);

            expect(choice.isWait()).toBe(true);
            expect(choice.readWaitReason()).toBe(DeferredReason.BatteryLow);
            expect(choice.waitCause).toBe(PaceWaitCause.Charging);
        });

        it('never adjusts on an unknown battery level', () => {
            expect(rulesWith(false).determinePace(stateOf(ThermalStatus.Nominal, null, false, false, false, null), ExecutionMode.Background).getPace()).toBe(Pace.Normal);
        });

        it('holds on the charger under the low level even on light thermal', () => {
            const choice = rulesWith(false).determinePace(stateOf(ThermalStatus.Light, null, false, false, false, 0.1), ExecutionMode.Background);

            expect(choice.isWait()).toBe(true);
            expect(choice.readWaitReason()).toBe(DeferredReason.BatteryLow);
            expect(choice.waitCause).toBe(PaceWaitCause.Charging);
        });
    });

    describe('outside a recording, one-level downgrade', () => {
        it('downgrades normal to gentle past the headroom threshold (0.9)', () => {
            expect(rulesWith(false).determinePace(stateOf(ThermalStatus.Nominal, 0.9, false, false, false, null), ExecutionMode.Background).getPace()).toBe(Pace.Gentle);
        });

        it('keeps the pace well below the headroom threshold (0.1)', () => {
            expect(rulesWith(false).determinePace(stateOf(ThermalStatus.Nominal, 0.1, false, false, false, null), ExecutionMode.Background).getPace()).toBe(Pace.Normal);
        });

        it('holds on cooling when the downgrade reaches paused during a recording', () => {
            const choice = rulesWith(true).determinePace(stateOf(ThermalStatus.Nominal, 0.9, true, false, false, null), ExecutionMode.Background);

            expect(choice.isWait()).toBe(true);
            expect(choice.readWaitReason()).toBe(DeferredReason.ThermalHeadroomStrained);
            expect(choice.waitCause).toBe(PaceWaitCause.Cooling);
        });

        it('downgrades normal to gentle under power saver', () => {
            expect(rulesWith(false).determinePace(stateOf(ThermalStatus.Nominal, null, false, false, true, null), ExecutionMode.Background).getPace()).toBe(Pace.Gentle);
        });

        it('holds on cooling under power saver (light)', () => {
            const choice = rulesWith(false).determinePace(stateOf(ThermalStatus.Light, null, false, false, true, null), ExecutionMode.Background);

            expect(choice.isWait()).toBe(true);
            expect(choice.readWaitReason()).toBe(DeferredReason.PowerSaverActive);
            expect(choice.waitCause).toBe(PaceWaitCause.Cooling);
        });
    });

    describe('during a recording', () => {
        it('refuses by default (the gentle setting ships disabled)', () => {
            const choice = rulesWith(false).determinePace(stateOf(ThermalStatus.Nominal, null, true, false, false, null), ExecutionMode.Background);

            expect(choice.isRefuse()).toBe(true);
            expect(choice.readRefusedReason()).toBe(RefusedReason.GentleDuringRecordingDisabled);
        });

        it('runs gentle on nominal thermal when the setting is enabled', () => {
            expect(rulesWith(true).determinePace(stateOf(ThermalStatus.Nominal, null, true, false, false, null), ExecutionMode.Background).getPace()).toBe(Pace.Gentle);
        });

        it('waits on light thermal even when the setting is enabled (cooling)', () => {
            const choice = rulesWith(true).determinePace(stateOf(ThermalStatus.Light, null, true, false, false, null), ExecutionMode.Background);

            expect(choice.isWait()).toBe(true);
            expect(choice.readWaitReason()).toBe(DeferredReason.ThermalLightOrWorse);
            expect(choice.waitCause).toBe(PaceWaitCause.Cooling);
        });
    });

    describe('during a recording, battery reserve', () => {
        it('holds on the charger under the reserved level even with the gentle setting enabled', () => {
            const choice = rulesWith(true).determinePace(stateOf(ThermalStatus.Nominal, null, true, false, false, 0.4), ExecutionMode.Background);

            expect(choice.isWait()).toBe(true);
            expect(choice.readWaitReason()).toBe(DeferredReason.BatteryReservedForRecording);
            expect(choice.waitCause).toBe(PaceWaitCause.Charging);
        });

        it('keeps the gentle pacing above the reserved level', () => {
            expect(rulesWith(true).determinePace(stateOf(ThermalStatus.Nominal, null, true, false, false, 0.6), ExecutionMode.Background).getPace()).toBe(Pace.Gentle);
        });

        it('ignores the reserve while charging', () => {
            expect(rulesWith(true).determinePace(stateOf(ThermalStatus.Nominal, null, true, true, false, 0.1), ExecutionMode.Background).getPace()).toBe(Pace.Gentle);
        });

        it('the thermal wait wins over the reserve (light thermal, low battery)', () => {
            const choice = rulesWith(true).determinePace(stateOf(ThermalStatus.Light, null, true, false, false, 0.4), ExecutionMode.Background);

            expect(choice.isWait()).toBe(true);
            expect(choice.readWaitReason()).toBe(DeferredReason.ThermalLightOrWorse);
            expect(choice.waitCause).toBe(PaceWaitCause.Cooling);
        });
    });

    describe('the wait reasons and the kept refusals', () => {
        it('a Severe-or-worse snapshot waits with its thermal reason (cooling)', () => {
            const choice = rulesWith(true).determinePace(stateOf(ThermalStatus.Severe, null, false, false, false, null), ExecutionMode.Background);

            expect(choice.isWait()).toBe(true);
            expect(choice.readWaitReason()).toBe(DeferredReason.ThermalSevereOrWorse);
            expect(choice.waitCause).toBe(PaceWaitCause.Cooling);
        });

        it('a recording with the Gentle setting off refuses with the setting reason', () => {
            const choice = rulesWith(false).determinePace(stateOf(ThermalStatus.Nominal, null, true, false, false, null), ExecutionMode.Background);

            expect(choice.isRefuse()).toBe(true);
            expect(choice.readRefusedReason()).toBe(RefusedReason.GentleDuringRecordingDisabled);
        });

        it('a recording under the reserved level waits on the charger with the battery reason', () => {
            const choice = rulesWith(true).determinePace(stateOf(ThermalStatus.Nominal, null, true, false, false, 0.4), ExecutionMode.Background);

            expect(choice.isWait()).toBe(true);
            expect(choice.readWaitReason()).toBe(DeferredReason.BatteryReservedForRecording);
            expect(choice.waitCause).toBe(PaceWaitCause.Charging);
        });

        it('a recording on light thermal waits with its thermal reason even with a low battery', () => {
            const choice = rulesWith(true).determinePace(stateOf(ThermalStatus.Light, null, true, false, false, 0.4), ExecutionMode.Background);

            expect(choice.isWait()).toBe(true);
            expect(choice.readWaitReason()).toBe(DeferredReason.ThermalLightOrWorse);
            expect(choice.waitCause).toBe(PaceWaitCause.Cooling);
        });

        it('a duty snapshot under the low level waits on the charger with the battery reason', () => {
            const choice = rulesWith(true).determinePace(stateOf(ThermalStatus.Nominal, null, false, false, false, 0.1), ExecutionMode.Background);

            expect(choice.isWait()).toBe(true);
            expect(choice.readWaitReason()).toBe(DeferredReason.BatteryLow);
            expect(choice.waitCause).toBe(PaceWaitCause.Charging);
        });

        it('a Moderate duty snapshot waits with its thermal reason (cooling)', () => {
            const choice = rulesWith(true).determinePace(stateOf(ThermalStatus.Moderate, null, false, false, false, null), ExecutionMode.Background);

            expect(choice.isWait()).toBe(true);
            expect(choice.readWaitReason()).toBe(DeferredReason.ThermalModerateOrWorse);
            expect(choice.waitCause).toBe(PaceWaitCause.Cooling);
        });

        it('a strained nominal duty on battery holds on the charger with the battery reason, not a thermal one', () => {
            // the power saver strains the nominal thermal to Gentle, then the 30 %
            // battery downgrades it to Paused: the hold is the battery's, not the
            // thermal level's
            const choice = rulesWith(false).determinePace(stateOf(ThermalStatus.Nominal, null, false, false, true, 0.3), ExecutionMode.Background);

            expect(choice.isWait()).toBe(true);
            expect(choice.readWaitReason()).toBe(DeferredReason.BatteryLow);
            expect(choice.waitCause).toBe(PaceWaitCause.Charging);
        });

        it('a gentle recording pace past the headroom threshold waits on cooling with the headroom reason, not the setting one', () => {
            // the gentle setting is enabled: the hold comes from the strained
            // headroom, not from a disabled setting
            const choice = rulesWith(true).determinePace(stateOf(ThermalStatus.Nominal, 0.9, true, false, false, null), ExecutionMode.Background);

            expect(choice.isWait()).toBe(true);
            expect(choice.readWaitReason()).toBe(DeferredReason.ThermalHeadroomStrained);
            expect(choice.waitCause).toBe(PaceWaitCause.Cooling);
        });
    });

    describe('pause durations (duty cycle)', () => {
        it('pauses gentle for the full duration of the last unit', () => {
            expect(rulesWith(false).getPauseAfter(Pace.Gentle, 20000)).toBe(20000);
        });

        it('pauses normal for a tenth of the last unit', () => {
            expect(rulesWith(false).getPauseAfter(Pace.Normal, 20000)).toBe(2000);
        });

        it('caps the pause at MAX_PAUSE_MS', () => {
            expect(rulesWith(false).getPauseAfter(Pace.Gentle, 60000)).toBe(PaceRules.MAX_PAUSE_MS);
        });

        it('never waits on full', () => {
            expect(rulesWith(false).getPauseAfter(Pace.Full, 20000)).toBe(0);
        });

        it('never waits on paused', () => {
            expect(rulesWith(false).getPauseAfter(Pace.Paused, 20000)).toBe(0);
        });
    });
});
