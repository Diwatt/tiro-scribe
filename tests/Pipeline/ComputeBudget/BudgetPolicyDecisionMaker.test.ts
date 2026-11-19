/**
 * BudgetPolicyDecisionMaker tests: one test per decision-table row (docs/plan-pipeline-
 * live-differe.md § 4) — thermal levels outside and during a recording, the
 * Gentle opt-in during a recording, the now-mode gate, and the one-level
 * downgrade once the headroom passes the downgrade threshold or under power
 * saver.
 */

import { DeviceSignalSnapshot, ThermalStatus, BudgetPreferences, BudgetPolicyDecisionMaker, BudgetPacing } from '@/Pipeline';

const policyWith = (isGentleDuringRecordingEnabled: boolean): BudgetPolicyDecisionMaker => new BudgetPolicyDecisionMaker(new BudgetPreferences(isGentleDuringRecordingEnabled));

const snapshotOf = (
    thermalStatus: ThermalStatus,
    headroom: number | null,
    isRecordingInProgress: boolean,
    isPowerSaverActive: boolean,
): DeviceSignalSnapshot => DeviceSignalSnapshot.create(thermalStatus, headroom, isRecordingInProgress, false, isPowerSaverActive, null);

describe('BudgetPolicyDecisionMaker', () => {
    describe('outside a recording', () => {
        it('pauses on critical thermal', () => {
            expect(policyWith(false).getPacingOf(snapshotOf(ThermalStatus.Critical, null, false, false))).toBe(BudgetPacing.Paused);
        });

        it('pauses on shutdown thermal', () => {
            expect(policyWith(false).getPacingOf(snapshotOf(ThermalStatus.Shutdown, null, false, false))).toBe(BudgetPacing.Paused);
        });

        it('pauses on severe thermal', () => {
            expect(policyWith(false).getPacingOf(snapshotOf(ThermalStatus.Severe, null, false, false))).toBe(BudgetPacing.Paused);
        });

        it('pauses on moderate thermal', () => {
            expect(policyWith(false).getPacingOf(snapshotOf(ThermalStatus.Moderate, null, false, false))).toBe(BudgetPacing.Paused);
        });

        it('runs gentle on light thermal', () => {
            expect(policyWith(false).getPacingOf(snapshotOf(ThermalStatus.Light, null, false, false))).toBe(BudgetPacing.Gentle);
        });

        it('runs normal on nominal thermal', () => {
            expect(policyWith(false).getPacingOf(snapshotOf(ThermalStatus.Nominal, null, false, false))).toBe(BudgetPacing.Normal);
        });
    });

    describe('during a recording', () => {
        it('pauses by default (the gentle setting ships disabled)', () => {
            expect(policyWith(false).getPacingOf(snapshotOf(ThermalStatus.Nominal, null, true, false))).toBe(BudgetPacing.Paused);
        });

        it('runs gentle on nominal thermal when the setting is enabled', () => {
            expect(policyWith(true).getPacingOf(snapshotOf(ThermalStatus.Nominal, null, true, false))).toBe(BudgetPacing.Gentle);
        });

        it('pauses on light thermal even when the setting is enabled', () => {
            expect(policyWith(true).getPacingOf(snapshotOf(ThermalStatus.Light, null, true, false))).toBe(BudgetPacing.Paused);
        });
    });

    describe('one-level downgrade', () => {
        it('downgrades normal to gentle past the headroom threshold (0.9)', () => {
            expect(policyWith(false).getPacingOf(snapshotOf(ThermalStatus.Nominal, 0.9, false, false))).toBe(BudgetPacing.Gentle);
        });

        it('keeps the regime well below the headroom threshold (0.1)', () => {
            expect(policyWith(false).getPacingOf(snapshotOf(ThermalStatus.Nominal, 0.1, false, false))).toBe(BudgetPacing.Normal);
        });

        it('downgrades gentle to paused past the headroom threshold during a recording', () => {
            expect(policyWith(true).getPacingOf(snapshotOf(ThermalStatus.Nominal, 0.9, true, false))).toBe(BudgetPacing.Paused);
        });

        it('downgrades normal to gentle under power saver', () => {
            expect(policyWith(false).getPacingOf(snapshotOf(ThermalStatus.Nominal, null, false, true))).toBe(BudgetPacing.Gentle);
        });

        it('downgrades gentle to paused under power saver', () => {
            expect(policyWith(false).getPacingOf(snapshotOf(ThermalStatus.Light, null, false, true))).toBe(BudgetPacing.Paused);
        });
    });

    describe('pause durations (duty cycle)', () => {
        it('pauses gentle for the full duration of the last unit', () => {
            expect(policyWith(false).computePauseMs(BudgetPacing.Gentle, 20000)).toBe(20000);
        });

        it('pauses normal for a tenth of the last unit', () => {
            expect(policyWith(false).computePauseMs(BudgetPacing.Normal, 20000)).toBe(2000);
        });

        it('caps the pause at MAX_PAUSE_MS', () => {
            expect(policyWith(false).computePauseMs(BudgetPacing.Gentle, 60000)).toBe(BudgetPolicyDecisionMaker.MAX_PAUSE_MS);
        });

        it('never waits on full', () => {
            expect(policyWith(false).computePauseMs(BudgetPacing.Full, 20000)).toBe(0);
        });

        it('never waits on paused', () => {
            expect(policyWith(false).computePauseMs(BudgetPacing.Paused, 20000)).toBe(0);
        });
    });
});
