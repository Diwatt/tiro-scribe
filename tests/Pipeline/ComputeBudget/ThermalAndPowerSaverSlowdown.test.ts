/**
 * ThermalAndPowerSaverSlowdown tests: the strain overlay on the pace — detection past the
 * headroom threshold or under power saver, the one-level slow-down and the
 * strain reason carried by a reached Paused.
 */

import { DeviceState, ThermalStatus, ThermalAndPowerSaverSlowdown, Pace, WaitReason, WaitingFor } from '@/Pipeline';

const downgrade = new ThermalAndPowerSaverSlowdown();

const stateOf = (headroom: number | null, isPowerSaverActive: boolean): DeviceState =>
    new DeviceState(ThermalStatus.Nominal, headroom, false, false, isPowerSaverActive, null, null);

describe('ThermalAndPowerSaverSlowdown', () => {
    it('keeps the pace on an unknown headroom without power saver', () => {
        expect(downgrade.applyTo(stateOf(null, false), Pace.Normal).getPace()).toBe(Pace.Normal);
    });

    it('keeps the pace below the headroom threshold', () => {
        expect(downgrade.applyTo(stateOf(0.1, false), Pace.Gentle).getPace()).toBe(Pace.Gentle);
    });

    it('keeps the pace at the exact headroom threshold', () => {
        expect(downgrade.applyTo(stateOf(0.35, false), Pace.Normal).getPace()).toBe(Pace.Normal);
    });

    it('slows one level down past the headroom threshold', () => {
        expect(downgrade.applyTo(stateOf(0.9, false), Pace.Normal).getPace()).toBe(Pace.Gentle);
    });

    it('waits on cooling with the headroom reason when the slow-down reaches paused', () => {
        const decision = downgrade.applyTo(stateOf(0.9, false), Pace.Gentle);

        expect(decision.isWaiting()).toBe(true);
        expect(decision.getWaitReason()).toBe(WaitReason.ThermalHeadroomLow);
        expect(decision.waitCause).toBe(WaitingFor.Cooling);
    });

    it('slows one level down under power saver', () => {
        expect(downgrade.applyTo(stateOf(null, true), Pace.Normal).getPace()).toBe(Pace.Gentle);
    });

    it('waits on cooling with the power saver reason when the slow-down reaches paused', () => {
        const decision = downgrade.applyTo(stateOf(null, true), Pace.Gentle);

        expect(decision.isWaiting()).toBe(true);
        expect(decision.getWaitReason()).toBe(WaitReason.PowerSaverActive);
        expect(decision.waitCause).toBe(WaitingFor.Cooling);
    });
});
