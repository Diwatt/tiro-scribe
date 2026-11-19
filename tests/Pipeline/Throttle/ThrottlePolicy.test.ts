/**
 * ThrottlePolicy tests: one test per decision-table row (docs/plan-pipeline-
 * live-differe.md § 4) — thermal levels outside and during a recording, the
 * Gentle opt-in during a recording, the now-mode gate, and the one-level
 * downgrade for low thermal headroom or active power saver.
 */

import type { ThrottlePreferences } from '@/Pipeline';
import { DeviceSignalSnapshot, ThermalStatus, ThrottlePolicy, ThrottleRegime } from '@/Pipeline';

const preferencesWith = (isGentleDuringRecordingEnabled: boolean): ThrottlePreferences => ({
    isGentleDuringRecordingEnabled: () => isGentleDuringRecordingEnabled,
});

const policyWith = (isGentleDuringRecordingEnabled: boolean): ThrottlePolicy => new ThrottlePolicy(preferencesWith(isGentleDuringRecordingEnabled));

const snapshotOf = (
    thermalStatus: ThermalStatus,
    headroom: number | null,
    isRecordingInProgress: boolean,
    isPowerSaverActive: boolean,
): DeviceSignalSnapshot => DeviceSignalSnapshot.create(thermalStatus, headroom, isRecordingInProgress, false, isPowerSaverActive);

describe('ThrottlePolicy', () => {
    describe('outside a recording', () => {
        it('pauses on critical thermal', () => {
            expect(policyWith(false).regimeOf(snapshotOf(ThermalStatus.Critical, null, false, false))).toBe(ThrottleRegime.Paused);
        });

        it('pauses on shutdown thermal', () => {
            expect(policyWith(false).regimeOf(snapshotOf(ThermalStatus.Shutdown, null, false, false))).toBe(ThrottleRegime.Paused);
        });

        it('pauses on severe thermal', () => {
            expect(policyWith(false).regimeOf(snapshotOf(ThermalStatus.Severe, null, false, false))).toBe(ThrottleRegime.Paused);
        });

        it('pauses on moderate thermal', () => {
            expect(policyWith(false).regimeOf(snapshotOf(ThermalStatus.Moderate, null, false, false))).toBe(ThrottleRegime.Paused);
        });

        it('runs gentle on light thermal', () => {
            expect(policyWith(false).regimeOf(snapshotOf(ThermalStatus.Light, null, false, false))).toBe(ThrottleRegime.Gentle);
        });

        it('runs normal on nominal thermal', () => {
            expect(policyWith(false).regimeOf(snapshotOf(ThermalStatus.Nominal, null, false, false))).toBe(ThrottleRegime.Normal);
        });
    });

    describe('during a recording', () => {
        it('pauses by default (the gentle setting ships disabled)', () => {
            expect(policyWith(false).regimeOf(snapshotOf(ThermalStatus.Nominal, null, true, false))).toBe(ThrottleRegime.Paused);
        });

        it('runs gentle on nominal thermal when the setting is enabled', () => {
            expect(policyWith(true).regimeOf(snapshotOf(ThermalStatus.Nominal, null, true, false))).toBe(ThrottleRegime.Gentle);
        });

        it('pauses on light thermal even when the setting is enabled', () => {
            expect(policyWith(true).regimeOf(snapshotOf(ThermalStatus.Light, null, true, false))).toBe(ThrottleRegime.Paused);
        });
    });

    describe('now mode', () => {
        it('refuses a run on severe thermal', () => {
            expect(policyWith(false).isNowRunAllowed(snapshotOf(ThermalStatus.Severe, null, false, false))).toBe(false);
        });

        it('refuses a run on critical thermal', () => {
            expect(policyWith(false).isNowRunAllowed(snapshotOf(ThermalStatus.Critical, null, false, false))).toBe(false);
        });

        it('refuses a run while a recording is in progress', () => {
            expect(policyWith(false).isNowRunAllowed(snapshotOf(ThermalStatus.Nominal, null, true, false))).toBe(false);
        });

        it('allows a run on nominal thermal without a recording', () => {
            expect(policyWith(false).isNowRunAllowed(snapshotOf(ThermalStatus.Nominal, null, false, false))).toBe(true);
        });
    });

    describe('one-level downgrade', () => {
        it('downgrades normal to gentle below the headroom threshold', () => {
            const lowHeadroom = ThrottlePolicy.LOW_HEADROOM - 0.1;
            expect(policyWith(false).regimeOf(snapshotOf(ThermalStatus.Nominal, lowHeadroom, false, false))).toBe(ThrottleRegime.Gentle);
        });

        it('downgrades gentle to paused below the headroom threshold during a recording', () => {
            const lowHeadroom = ThrottlePolicy.LOW_HEADROOM - 0.1;
            expect(policyWith(true).regimeOf(snapshotOf(ThermalStatus.Nominal, lowHeadroom, true, false))).toBe(ThrottleRegime.Paused);
        });

        it('keeps the regime above the headroom threshold', () => {
            const highHeadroom = ThrottlePolicy.LOW_HEADROOM + 0.1;
            expect(policyWith(false).regimeOf(snapshotOf(ThermalStatus.Nominal, highHeadroom, false, false))).toBe(ThrottleRegime.Normal);
        });

        it('downgrades normal to gentle under power saver', () => {
            expect(policyWith(false).regimeOf(snapshotOf(ThermalStatus.Nominal, null, false, true))).toBe(ThrottleRegime.Gentle);
        });

        it('downgrades gentle to paused under power saver', () => {
            expect(policyWith(false).regimeOf(snapshotOf(ThermalStatus.Light, null, false, true))).toBe(ThrottleRegime.Paused);
        });
    });

    describe('pause durations (duty cycle)', () => {
        it('pauses gentle for the full duration of the last unit', () => {
            expect(policyWith(false).getPauseMsOf(ThrottleRegime.Gentle, 20000)).toBe(20000);
        });

        it('pauses normal for a tenth of the last unit', () => {
            expect(policyWith(false).getPauseMsOf(ThrottleRegime.Normal, 20000)).toBe(2000);
        });

        it('caps the pause at MAX_PAUSE_MS', () => {
            expect(policyWith(false).getPauseMsOf(ThrottleRegime.Gentle, 60000)).toBe(ThrottlePolicy.MAX_PAUSE_MS);
        });

        it('never waits on full', () => {
            expect(policyWith(false).getPauseMsOf(ThrottleRegime.Full, 20000)).toBe(0);
        });

        it('never waits on paused', () => {
            expect(policyWith(false).getPauseMsOf(ThrottleRegime.Paused, 20000)).toBe(0);
        });
    });
});
