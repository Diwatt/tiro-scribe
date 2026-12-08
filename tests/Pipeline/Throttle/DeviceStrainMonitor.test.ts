/**
 * DeviceStrainMonitor tests: the strain overlay on the pace - the
 * hysteresis of the measured headroom (engage past 0.7, release at 0.6, the
 * band in between holds the previous state), the latch reset when a state
 * arrives without a measured headroom (an iOS estimate never engages the
 * headroom rule), and the power-saver slow-down with its own reason.
 */

import { DeviceState, ThermalStatus, DeviceStrainMonitor, Pace, WaitReason, ResumeCondition } from '@/Pipeline';
import { GrantedPace } from '@/Pipeline/Throttle/Value/GrantedPace';
import { Verdict } from '@/Pipeline/Throttle/Value/Verdict';

const stateOf = (
    headroom: number | null,
    isPowerSaverActive: boolean,
    isThermalHeadroomMeasured: boolean,
): DeviceState =>
    new DeviceState(ThermalStatus.Nominal, headroom, isThermalHeadroomMeasured, false, false, isPowerSaverActive, null, null);

describe('DeviceStrainMonitor', () => {
    let downgrade: DeviceStrainMonitor;

    beforeEach(() => {
        downgrade = new DeviceStrainMonitor();
    });

    it('keeps the pace on an unknown headroom without power saver', () => {
        expect(downgrade.applyTo(stateOf(null, false, false), Pace.Normal)).toEqual(new GrantedPace(Pace.Normal));
    });

    it('keeps the pace below the headroom downgrade threshold', () => {
        expect(downgrade.applyTo(stateOf(0.1, false, true), Pace.Gentle)).toEqual(new GrantedPace(Pace.Gentle));
    });

    it('keeps the pace at the exact headroom downgrade threshold', () => {
        expect(downgrade.applyTo(stateOf(0.7, false, true), Pace.Normal)).toEqual(new GrantedPace(Pace.Normal));
    });

    it('slows one level down past the headroom downgrade threshold', () => {
        expect(downgrade.applyTo(stateOf(0.71, false, true), Pace.Normal)).toEqual(new GrantedPace(Pace.Gentle));
    });

    it('waits on cooling with the headroom reason when the slow-down reaches paused', () => {
        const decision = downgrade.applyTo(stateOf(0.9, false, true), Pace.Gentle);

        expect(decision.verdict).toBe(Verdict.Waiting);
        expect(decision).toMatchObject({ verdict: Verdict.Waiting, reason: WaitReason.ThermalHeadroomLow });
        expect(decision).toMatchObject({ resumeWhen: ResumeCondition.DeviceCooled });
    });

    it('holds the engagement through the hysteresis band (0.6 < headroom <= 0.7)', () => {
        expect(downgrade.applyTo(stateOf(0.9, false, true), Pace.Normal)).toEqual(new GrantedPace(Pace.Gentle));
        expect(downgrade.applyTo(stateOf(0.65, false, true), Pace.Normal)).toEqual(new GrantedPace(Pace.Gentle));
    });

    it('releases the engagement at the release threshold and keeps it released in the band', () => {
        expect(downgrade.applyTo(stateOf(0.9, false, true), Pace.Normal)).toEqual(new GrantedPace(Pace.Gentle));
        expect(downgrade.applyTo(stateOf(0.6, false, true), Pace.Normal)).toEqual(new GrantedPace(Pace.Normal));
        // the latch is released: a value back in the band stays unengaged
        expect(downgrade.applyTo(stateOf(0.65, false, true), Pace.Normal)).toEqual(new GrantedPace(Pace.Normal));
    });

    it('never engages on a level-derived estimate (an iOS fair 0.4 stays unslowed)', () => {
        expect(downgrade.applyTo(stateOf(0.4, false, false), Pace.Normal)).toEqual(new GrantedPace(Pace.Normal));
    });

    it('resets the latch when a state arrives without a measured headroom', () => {
        expect(downgrade.applyTo(stateOf(0.9, false, true), Pace.Normal)).toEqual(new GrantedPace(Pace.Gentle));

        // the estimate states carry no measurement: the latch must not survive it
        expect(downgrade.applyTo(stateOf(0.4, false, false), Pace.Normal)).toEqual(new GrantedPace(Pace.Normal));
        // released, a band value cannot re-engage alone
        expect(downgrade.applyTo(stateOf(0.65, false, true), Pace.Normal)).toEqual(new GrantedPace(Pace.Normal));
    });

    it('slows one level down under power saver', () => {
        expect(downgrade.applyTo(stateOf(null, true, false), Pace.Normal)).toEqual(new GrantedPace(Pace.Gentle));
    });

    it('waits on the power saver lifting with the power saver reason when the slow-down reaches paused', () => {
        const decision = downgrade.applyTo(stateOf(null, true, false), Pace.Gentle);

        expect(decision.verdict).toBe(Verdict.Waiting);
        expect(decision).toMatchObject({ verdict: Verdict.Waiting, reason: WaitReason.PowerSaverActive });
        // never the cooling cause: no cooling probe applies to a power saver wait
        expect(decision).toMatchObject({ resumeWhen: ResumeCondition.PowerSaverDisabled });
    });

    it('the headroom reason wins when both strains are active', () => {
        const decision = downgrade.applyTo(stateOf(0.9, true, true), Pace.Gentle);

        expect(decision.verdict).toBe(Verdict.Waiting);
        expect(decision).toMatchObject({ verdict: Verdict.Waiting, reason: WaitReason.ThermalHeadroomLow });
    });
});
