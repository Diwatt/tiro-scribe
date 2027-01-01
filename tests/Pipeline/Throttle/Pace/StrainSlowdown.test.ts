/**
 * StrainSlowdown tests: the strain overlay on the pace - the hysteresis of the
 * measured headroom (engage past 0.8, release at 0.7, the band in between holds
 * the previous state), the latch reset when a state arrives without a measured
 * headroom (an iOS estimate never engages the headroom rule), and the
 * power-saver slow-down with its own reason.
 */

import { DeviceState, PowerReading, ThermalReading, ThermalStatus, StrainSlowdown } from '@/Pipeline';
import { GrantedPace } from '@/Pipeline/Throttle/Pace/Value/GrantedPace';
import { Pace } from '@/Pipeline/Throttle/Pace/Value/Pace';
import { Ruling } from '@/Pipeline/Throttle/Pace/Value/Ruling';
import { StrainLatch } from '@/Pipeline/Throttle/Pace/Value/StrainLatch';
import { Verdict } from '@/Pipeline/Throttle/Value/Verdict';
import { ResumeCondition } from '@/Pipeline/Throttle/Postponement/Value/ResumeCondition';
import { WaitReason } from '@/Pipeline/Throttle/Postponement/Value/WaitReason';

const stateOf = (
    headroom: number | null,
    isPowerSaverActive: boolean,
    isThermalHeadroomMeasured: boolean,
): DeviceState =>
    new DeviceState(
        new ThermalReading(ThermalStatus.Nominal, headroom, isThermalHeadroomMeasured),
        new PowerReading(false, isPowerSaverActive, null),
        false,
        null,
    );

describe('StrainSlowdown', () => {
    let slowdown: StrainSlowdown;

    beforeEach(() => {
        slowdown = new StrainSlowdown();
    });

    const apply = (state: DeviceState, pace: Pace, latch: StrainLatch = StrainLatch.released()): Ruling =>
        slowdown.apply(state, pace, latch);

    it('keeps the pace on an unknown headroom without power saver', () => {
        expect(apply(stateOf(null, false, false), Pace.Normal).decision).toEqual(new GrantedPace(Pace.Normal));
    });

    it('keeps the pace below the headroom downgrade threshold', () => {
        expect(apply(stateOf(0.1, false, true), Pace.Gentle).decision).toEqual(new GrantedPace(Pace.Gentle));
    });

    it('keeps the pace at the exact headroom downgrade threshold', () => {
        expect(apply(stateOf(0.8, false, true), Pace.Normal).decision).toEqual(new GrantedPace(Pace.Normal));
    });

    it('keeps Normal on the warm Pixel 10a headroom (nominal, 0.74)', () => {
        expect(apply(stateOf(0.74, false, true), Pace.Normal).decision).toEqual(new GrantedPace(Pace.Normal));
    });

    it('slows one level down past the headroom downgrade threshold', () => {
        expect(apply(stateOf(0.81, false, true), Pace.Normal).decision).toEqual(new GrantedPace(Pace.Gentle));
    });

    it('waits on cooling with the headroom reason when the slow-down reaches paused', () => {
        const decision = apply(stateOf(0.9, false, true), Pace.Gentle).decision;

        expect(decision.verdict).toBe(Verdict.Waiting);
        expect(decision).toMatchObject({ verdict: Verdict.Waiting, reason: WaitReason.ThermalHeadroomLow });
        expect(decision).toMatchObject({ resumeWhen: ResumeCondition.DeviceCooled });
    });

    it('holds the engagement through the hysteresis band (0.7 < headroom <= 0.8)', () => {
        const first = apply(stateOf(0.9, false, true), Pace.Normal);
        const second = apply(stateOf(0.75, false, true), Pace.Normal, first.strainLatch);

        expect(second.decision).toEqual(new GrantedPace(Pace.Gentle));
    });

    it('releases the engagement at the release threshold and keeps it released in the band', () => {
        const first = apply(stateOf(0.9, false, true), Pace.Normal);
        const second = apply(stateOf(0.7, false, true), Pace.Normal, first.strainLatch);
        const third = apply(stateOf(0.75, false, true), Pace.Normal, second.strainLatch);

        expect(second.decision).toEqual(new GrantedPace(Pace.Normal));
        expect(third.decision).toEqual(new GrantedPace(Pace.Normal));
    });

    it('never engages on a level-derived estimate (an iOS fair 0.4 stays unslowed)', () => {
        expect(apply(stateOf(0.4, false, false), Pace.Normal).decision).toEqual(new GrantedPace(Pace.Normal));
    });

    it('resets the latch when a state arrives without a measured headroom', () => {
        const engaged = apply(stateOf(0.9, false, true), Pace.Normal);
        const reset = apply(stateOf(0.4, false, false), Pace.Normal, engaged.strainLatch);
        const band = apply(stateOf(0.75, false, true), Pace.Normal, reset.strainLatch);

        expect(reset.decision).toEqual(new GrantedPace(Pace.Normal));
        expect(band.decision).toEqual(new GrantedPace(Pace.Normal));
    });

    it('slows one level down under power saver', () => {
        expect(apply(stateOf(null, true, false), Pace.Normal).decision).toEqual(new GrantedPace(Pace.Gentle));
    });

    it('waits on the power saver lifting with the power saver reason when the slow-down reaches paused', () => {
        const decision = apply(stateOf(null, true, false), Pace.Gentle).decision;

        expect(decision.verdict).toBe(Verdict.Waiting);
        expect(decision).toMatchObject({ verdict: Verdict.Waiting, reason: WaitReason.PowerSaverActive });
        // never the cooling cause: no cooling probe applies to a power saver wait
        expect(decision).toMatchObject({ resumeWhen: ResumeCondition.PowerSaverDisabled });
    });

    it('the headroom reason wins when both strains are active', () => {
        const decision = apply(stateOf(0.9, true, true), Pace.Gentle).decision;

        expect(decision.verdict).toBe(Verdict.Waiting);
        expect(decision).toMatchObject({ verdict: Verdict.Waiting, reason: WaitReason.ThermalHeadroomLow });
    });
});
