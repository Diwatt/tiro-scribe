/**
 * PaceRules tests: one test per decision-table row (docs/plan-pipeline-live-
 * differe.md § 4) — thermal levels outside and during a recording, the Gentle
 * opt-in during a recording, the one-level downgrade once the headroom passes
 * the downgrade threshold or under power saver, the charging and battery
 * rows, the refusal reason carried by each paused choice, and the duty-cycle
 * pause factors.
 */

import { DeviceState, ThermalStatus, PaceSettings, PaceRules, Pace, RefusedReason } from '@/Pipeline';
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
        it('pauses on critical thermal', () => {
            expect(rulesWith(false).determinePace(stateOf(ThermalStatus.Critical, null, false, false, false, null), ExecutionMode.Background).isRefuse()).toBe(true);
        });

        it('pauses on shutdown thermal', () => {
            expect(rulesWith(false).determinePace(stateOf(ThermalStatus.Shutdown, null, false, false, false, null), ExecutionMode.Background).isRefuse()).toBe(true);
        });

        it('pauses on severe thermal', () => {
            expect(rulesWith(false).determinePace(stateOf(ThermalStatus.Severe, null, false, false, false, null), ExecutionMode.Background).isRefuse()).toBe(true);
        });

        it('pauses on moderate thermal', () => {
            expect(rulesWith(false).determinePace(stateOf(ThermalStatus.Moderate, null, false, false, false, null), ExecutionMode.Background).isRefuse()).toBe(true);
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

        it('pauses on moderate thermal even when charging', () => {
            expect(rulesWith(false).determinePace(stateOf(ThermalStatus.Moderate, null, false, true, false, null), ExecutionMode.Background).isRefuse()).toBe(true);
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

        it('downgrades gentle to paused between the downgrade and the low level', () => {
            expect(rulesWith(false).determinePace(stateOf(ThermalStatus.Light, null, false, false, false, 0.35), ExecutionMode.Background).isRefuse()).toBe(true);
        });

        it('pauses under the low level', () => {
            expect(rulesWith(false).determinePace(stateOf(ThermalStatus.Nominal, null, false, false, false, 0.1), ExecutionMode.Background).isRefuse()).toBe(true);
        });

        it('never adjusts on an unknown battery level', () => {
            expect(rulesWith(false).determinePace(stateOf(ThermalStatus.Nominal, null, false, false, false, null), ExecutionMode.Background).getPace()).toBe(Pace.Normal);
        });

        it('pauses under the low level even on light thermal', () => {
            expect(rulesWith(false).determinePace(stateOf(ThermalStatus.Light, null, false, false, false, 0.1), ExecutionMode.Background).isRefuse()).toBe(true);
        });
    });

    describe('outside a recording, one-level downgrade', () => {
        it('downgrades normal to gentle past the headroom threshold (0.9)', () => {
            expect(rulesWith(false).determinePace(stateOf(ThermalStatus.Nominal, 0.9, false, false, false, null), ExecutionMode.Background).getPace()).toBe(Pace.Gentle);
        });

        it('keeps the pace well below the headroom threshold (0.1)', () => {
            expect(rulesWith(false).determinePace(stateOf(ThermalStatus.Nominal, 0.1, false, false, false, null), ExecutionMode.Background).getPace()).toBe(Pace.Normal);
        });

        it('downgrades gentle to paused past the headroom threshold during a recording', () => {
            expect(rulesWith(true).determinePace(stateOf(ThermalStatus.Nominal, 0.9, true, false, false, null), ExecutionMode.Background).isRefuse()).toBe(true);
        });

        it('downgrades normal to gentle under power saver', () => {
            expect(rulesWith(false).determinePace(stateOf(ThermalStatus.Nominal, null, false, false, true, null), ExecutionMode.Background).getPace()).toBe(Pace.Gentle);
        });

        it('downgrades gentle to paused under power saver', () => {
            expect(rulesWith(false).determinePace(stateOf(ThermalStatus.Light, null, false, false, true, null), ExecutionMode.Background).isRefuse()).toBe(true);
        });
    });

    describe('during a recording', () => {
        it('pauses by default (the gentle setting ships disabled)', () => {
            expect(rulesWith(false).determinePace(stateOf(ThermalStatus.Nominal, null, true, false, false, null), ExecutionMode.Background).isRefuse()).toBe(true);
        });

        it('runs gentle on nominal thermal when the setting is enabled', () => {
            expect(rulesWith(true).determinePace(stateOf(ThermalStatus.Nominal, null, true, false, false, null), ExecutionMode.Background).getPace()).toBe(Pace.Gentle);
        });

        it('pauses on light thermal even when the setting is enabled', () => {
            expect(rulesWith(true).determinePace(stateOf(ThermalStatus.Light, null, true, false, false, null), ExecutionMode.Background).isRefuse()).toBe(true);
        });
    });

    describe('during a recording, battery reserve', () => {
        it('pauses under the reserved level even with the gentle setting enabled', () => {
            expect(rulesWith(true).determinePace(stateOf(ThermalStatus.Nominal, null, true, false, false, 0.4), ExecutionMode.Background).isRefuse()).toBe(true);
        });

        it('keeps the gentle pacing above the reserved level', () => {
            expect(rulesWith(true).determinePace(stateOf(ThermalStatus.Nominal, null, true, false, false, 0.6), ExecutionMode.Background).getPace()).toBe(Pace.Gentle);
        });

        it('ignores the reserve while charging', () => {
            expect(rulesWith(true).determinePace(stateOf(ThermalStatus.Nominal, null, true, true, false, 0.1), ExecutionMode.Background).getPace()).toBe(Pace.Gentle);
        });

        it('the thermal pause wins over the reserve (light thermal, low battery)', () => {
            expect(rulesWith(true).determinePace(stateOf(ThermalStatus.Light, null, true, false, false, 0.4), ExecutionMode.Background).isRefuse()).toBe(true);
        });
    });

    describe('the refusal reasons', () => {
        it('a Severe-or-worse snapshot pauses with its thermal reason', () => {
            const choice = rulesWith(true).determinePace(stateOf(ThermalStatus.Severe, null, false, false, false, null), ExecutionMode.Background);

            expect(choice.isRefuse()).toBe(true);
            expect(choice.readRefusedReason()).toBe(RefusedReason.ThermalSevereOrWorse);
        });

        it('a recording with the Gentle setting off pauses with the setting reason', () => {
            const choice = rulesWith(false).determinePace(stateOf(ThermalStatus.Nominal, null, true, false, false, null), ExecutionMode.Background);

            expect(choice.isRefuse()).toBe(true);
            expect(choice.readRefusedReason()).toBe(RefusedReason.GentleDuringRecordingDisabled);
        });

        it('a recording under the reserved level pauses with the battery reason', () => {
            const choice = rulesWith(true).determinePace(stateOf(ThermalStatus.Nominal, null, true, false, false, 0.4), ExecutionMode.Background);

            expect(choice.isRefuse()).toBe(true);
            expect(choice.readRefusedReason()).toBe(RefusedReason.BatteryReservedForRecording);
        });

        it('a recording on light thermal pauses with its thermal reason even with a low battery', () => {
            const choice = rulesWith(true).determinePace(stateOf(ThermalStatus.Light, null, true, false, false, 0.4), ExecutionMode.Background);

            expect(choice.isRefuse()).toBe(true);
            expect(choice.readRefusedReason()).toBe(RefusedReason.ThermalLightOrWorse);
        });

        it('a duty snapshot under the low level pauses with the battery reason', () => {
            const choice = rulesWith(true).determinePace(stateOf(ThermalStatus.Nominal, null, false, false, false, 0.1), ExecutionMode.Background);

            expect(choice.isRefuse()).toBe(true);
            expect(choice.readRefusedReason()).toBe(RefusedReason.BatteryLow);
        });

        it('a Moderate duty snapshot pauses with its thermal reason', () => {
            const choice = rulesWith(true).determinePace(stateOf(ThermalStatus.Moderate, null, false, false, false, null), ExecutionMode.Background);

            expect(choice.isRefuse()).toBe(true);
            expect(choice.readRefusedReason()).toBe(RefusedReason.ThermalModerateOrWorse);
        });

        it('a strained nominal duty on battery downgrades to Paused with the battery reason, not a thermal one', () => {
            // the power saver strains the nominal thermal to Gentle, then the 30 %
            // battery downgrades it to Paused: the pause is the battery's, not the
            // thermal level's
            const choice = rulesWith(false).determinePace(stateOf(ThermalStatus.Nominal, null, false, false, true, 0.3), ExecutionMode.Background);

            expect(choice.isRefuse()).toBe(true);
            expect(choice.readRefusedReason()).toBe(RefusedReason.BatteryLow);
        });

        it('a gentle recording pace past the headroom threshold pauses with the headroom reason, not the setting one', () => {
            // the gentle setting is enabled: the pause comes from the strained
            // headroom, not from a disabled setting
            const choice = rulesWith(true).determinePace(stateOf(ThermalStatus.Nominal, 0.9, true, false, false, null), ExecutionMode.Background);

            expect(choice.isRefuse()).toBe(true);
            expect(choice.readRefusedReason()).toBe(RefusedReason.ThermalHeadroomStrained);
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
