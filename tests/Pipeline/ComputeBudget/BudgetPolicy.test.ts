/**
 * BudgetPolicy tests: one test per decision-table row (docs/plan-pipeline-
 * live-differe.md § 4) — thermal levels outside and during a recording, the
 * Gentle opt-in during a recording, the now-mode gate, and the one-level
 * downgrade once the headroom passes the downgrade threshold or under power
 * saver.
 */

import type { BudgetPreferences } from '@/Pipeline';
import { DeviceSignalSnapshot, ThermalStatus, BudgetPolicy, BudgetRegime } from '@/Pipeline';

const preferencesWith = (isGentleDuringRecordingEnabled: boolean): BudgetPreferences => ({
    isGentleDuringRecordingEnabled: () => isGentleDuringRecordingEnabled,
});

const policyWith = (isGentleDuringRecordingEnabled: boolean): BudgetPolicy => new BudgetPolicy(preferencesWith(isGentleDuringRecordingEnabled));

const snapshotOf = (
    thermalStatus: ThermalStatus,
    headroom: number | null,
    isRecordingInProgress: boolean,
    isPowerSaverActive: boolean,
): DeviceSignalSnapshot => DeviceSignalSnapshot.create(thermalStatus, headroom, isRecordingInProgress, false, isPowerSaverActive, null);

describe('BudgetPolicy', () => {
    describe('outside a recording', () => {
        it('pauses on critical thermal', () => {
            expect(policyWith(false).getRegimeOf(snapshotOf(ThermalStatus.Critical, null, false, false))).toBe(BudgetRegime.Paused);
        });

        it('pauses on shutdown thermal', () => {
            expect(policyWith(false).getRegimeOf(snapshotOf(ThermalStatus.Shutdown, null, false, false))).toBe(BudgetRegime.Paused);
        });

        it('pauses on severe thermal', () => {
            expect(policyWith(false).getRegimeOf(snapshotOf(ThermalStatus.Severe, null, false, false))).toBe(BudgetRegime.Paused);
        });

        it('pauses on moderate thermal', () => {
            expect(policyWith(false).getRegimeOf(snapshotOf(ThermalStatus.Moderate, null, false, false))).toBe(BudgetRegime.Paused);
        });

        it('runs gentle on light thermal', () => {
            expect(policyWith(false).getRegimeOf(snapshotOf(ThermalStatus.Light, null, false, false))).toBe(BudgetRegime.Gentle);
        });

        it('runs normal on nominal thermal', () => {
            expect(policyWith(false).getRegimeOf(snapshotOf(ThermalStatus.Nominal, null, false, false))).toBe(BudgetRegime.Normal);
        });
    });

    describe('during a recording', () => {
        it('pauses by default (the gentle setting ships disabled)', () => {
            expect(policyWith(false).getRegimeOf(snapshotOf(ThermalStatus.Nominal, null, true, false))).toBe(BudgetRegime.Paused);
        });

        it('runs gentle on nominal thermal when the setting is enabled', () => {
            expect(policyWith(true).getRegimeOf(snapshotOf(ThermalStatus.Nominal, null, true, false))).toBe(BudgetRegime.Gentle);
        });

        it('pauses on light thermal even when the setting is enabled', () => {
            expect(policyWith(true).getRegimeOf(snapshotOf(ThermalStatus.Light, null, true, false))).toBe(BudgetRegime.Paused);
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
        it('downgrades normal to gentle past the headroom threshold (0.9)', () => {
            expect(policyWith(false).getRegimeOf(snapshotOf(ThermalStatus.Nominal, 0.9, false, false))).toBe(BudgetRegime.Gentle);
        });

        it('keeps the regime well below the headroom threshold (0.1)', () => {
            expect(policyWith(false).getRegimeOf(snapshotOf(ThermalStatus.Nominal, 0.1, false, false))).toBe(BudgetRegime.Normal);
        });

        it('downgrades gentle to paused past the headroom threshold during a recording', () => {
            expect(policyWith(true).getRegimeOf(snapshotOf(ThermalStatus.Nominal, 0.9, true, false))).toBe(BudgetRegime.Paused);
        });

        it('downgrades normal to gentle under power saver', () => {
            expect(policyWith(false).getRegimeOf(snapshotOf(ThermalStatus.Nominal, null, false, true))).toBe(BudgetRegime.Gentle);
        });

        it('downgrades gentle to paused under power saver', () => {
            expect(policyWith(false).getRegimeOf(snapshotOf(ThermalStatus.Light, null, false, true))).toBe(BudgetRegime.Paused);
        });
    });

    describe('pause durations (duty cycle)', () => {
        it('pauses gentle for the full duration of the last unit', () => {
            expect(policyWith(false).getPauseMsOf(BudgetRegime.Gentle, 20000)).toBe(20000);
        });

        it('pauses normal for a tenth of the last unit', () => {
            expect(policyWith(false).getPauseMsOf(BudgetRegime.Normal, 20000)).toBe(2000);
        });

        it('caps the pause at MAX_PAUSE_MS', () => {
            expect(policyWith(false).getPauseMsOf(BudgetRegime.Gentle, 60000)).toBe(BudgetPolicy.MAX_PAUSE_MS);
        });

        it('never waits on full', () => {
            expect(policyWith(false).getPauseMsOf(BudgetRegime.Full, 20000)).toBe(0);
        });

        it('never waits on paused', () => {
            expect(policyWith(false).getPauseMsOf(BudgetRegime.Paused, 20000)).toBe(0);
        });
    });
});
