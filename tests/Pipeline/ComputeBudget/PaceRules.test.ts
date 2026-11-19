/**
 * PaceRules tests: one test per decision-table row (docs/plan-pipeline-
 * live-differe.md § 4) — thermal levels outside and during a recording, the
 * Gentle opt-in during a recording, the one-level downgrade once the headroom
 * passes the downgrade threshold or under power saver, the refusal reason
 * carried by each paused choice, and the duty-cycle pause factors.
 */

import { DeviceState, ThermalStatus, PaceSettings, PaceRules, Pace, RefusedReason } from '@/Pipeline';

const policyWith = (isGentleDuringRecordingEnabled: boolean): PaceRules => new PaceRules(new PaceSettings(isGentleDuringRecordingEnabled));

const stateOf = (
    thermalStatus: ThermalStatus,
    headroom: number | null,
    isRecordingInProgress: boolean,
    isPowerSaverActive: boolean,
): DeviceState => DeviceState.create(thermalStatus, headroom, isRecordingInProgress, false, isPowerSaverActive, null);

describe('PaceRules', () => {
    describe('outside a recording', () => {
        it('pauses on critical thermal', () => {
            expect(policyWith(false).choosePace(stateOf(ThermalStatus.Critical, null, false, false)).pace).toBe(Pace.Paused);
        });

        it('pauses on shutdown thermal', () => {
            expect(policyWith(false).choosePace(stateOf(ThermalStatus.Shutdown, null, false, false)).pace).toBe(Pace.Paused);
        });

        it('pauses on severe thermal', () => {
            expect(policyWith(false).choosePace(stateOf(ThermalStatus.Severe, null, false, false)).pace).toBe(Pace.Paused);
        });

        it('pauses on moderate thermal', () => {
            expect(policyWith(false).choosePace(stateOf(ThermalStatus.Moderate, null, false, false)).pace).toBe(Pace.Paused);
        });

        it('runs gentle on light thermal', () => {
            expect(policyWith(false).choosePace(stateOf(ThermalStatus.Light, null, false, false)).pace).toBe(Pace.Gentle);
        });

        it('runs normal on nominal thermal', () => {
            expect(policyWith(false).choosePace(stateOf(ThermalStatus.Nominal, null, false, false)).pace).toBe(Pace.Normal);
        });
    });

    describe('during a recording', () => {
        it('pauses by default (the gentle setting ships disabled)', () => {
            expect(policyWith(false).choosePace(stateOf(ThermalStatus.Nominal, null, true, false)).pace).toBe(Pace.Paused);
        });

        it('runs gentle on nominal thermal when the setting is enabled', () => {
            expect(policyWith(true).choosePace(stateOf(ThermalStatus.Nominal, null, true, false)).pace).toBe(Pace.Gentle);
        });

        it('pauses on light thermal even when the setting is enabled', () => {
            expect(policyWith(true).choosePace(stateOf(ThermalStatus.Light, null, true, false)).pace).toBe(Pace.Paused);
        });
    });

    describe('one-level downgrade', () => {
        it('downgrades normal to gentle past the headroom threshold (0.9)', () => {
            expect(policyWith(false).choosePace(stateOf(ThermalStatus.Nominal, 0.9, false, false)).pace).toBe(Pace.Gentle);
        });

        it('keeps the pace well below the headroom threshold (0.1)', () => {
            expect(policyWith(false).choosePace(stateOf(ThermalStatus.Nominal, 0.1, false, false)).pace).toBe(Pace.Normal);
        });

        it('downgrades gentle to paused past the headroom threshold during a recording', () => {
            expect(policyWith(true).choosePace(stateOf(ThermalStatus.Nominal, 0.9, true, false)).pace).toBe(Pace.Paused);
        });

        it('downgrades normal to gentle under power saver', () => {
            expect(policyWith(false).choosePace(stateOf(ThermalStatus.Nominal, null, false, true)).pace).toBe(Pace.Gentle);
        });

        it('downgrades gentle to paused under power saver', () => {
            expect(policyWith(false).choosePace(stateOf(ThermalStatus.Light, null, false, true)).pace).toBe(Pace.Paused);
        });
    });

    describe('the refusal reasons', () => {
        it('a Severe-or-worse state pauses with its thermal reason', () => {
            const choice = policyWith(true).choosePace(stateOf(ThermalStatus.Severe, null, false, false));

            expect(choice.pace).toBe(Pace.Paused);
            expect(choice.reason).toBe(RefusedReason.ThermalSevereOrWorse);
        });

        it('a recording with the Gentle preference off pauses with the preference reason', () => {
            const choice = policyWith(false).choosePace(stateOf(ThermalStatus.Nominal, null, true, false));

            expect(choice.pace).toBe(Pace.Paused);
            expect(choice.reason).toBe(RefusedReason.GentleDuringRecordingDisabled);
        });

        it('a recording on light thermal pauses with its thermal reason even with the preference on', () => {
            const choice = policyWith(true).choosePace(stateOf(ThermalStatus.Light, null, true, false));

            expect(choice.pace).toBe(Pace.Paused);
            expect(choice.reason).toBe(RefusedReason.ThermalLightOrWorse);
        });

        it('a Moderate duty state pauses with its thermal reason', () => {
            const choice = policyWith(true).choosePace(stateOf(ThermalStatus.Moderate, null, false, false));

            expect(choice.pace).toBe(Pace.Paused);
            expect(choice.reason).toBe(RefusedReason.ThermalModerateOrWorse);
        });
    });

    describe('pause durations (duty cycle)', () => {
        it('pauses gentle for the full duration of the last unit', () => {
            expect(policyWith(false).getPauseAfter(Pace.Gentle, 20000)).toBe(20000);
        });

        it('pauses normal for a tenth of the last unit', () => {
            expect(policyWith(false).getPauseAfter(Pace.Normal, 20000)).toBe(2000);
        });

        it('caps the pause at MAX_PAUSE_MS', () => {
            expect(policyWith(false).getPauseAfter(Pace.Gentle, 60000)).toBe(PaceRules.MAX_PAUSE_MS);
        });

        it('never waits on full', () => {
            expect(policyWith(false).getPauseAfter(Pace.Full, 20000)).toBe(0);
        });

        it('never waits on paused', () => {
            expect(policyWith(false).getPauseAfter(Pace.Paused, 20000)).toBe(0);
        });
    });
});
