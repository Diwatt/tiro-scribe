import { DutyCyclePauseCalculator, Pace, DeviceState, ThermalStatus } from '@/Pipeline';

describe('DutyCyclePauseCalculator', () => {
    const dutyCyclePause = new DutyCyclePauseCalculator();

    const stateOf = (
        thermalStatus: ThermalStatus,
        headroom: number | null,
        isThermalHeadroomMeasured: boolean,
        isPowerSaverActive = false,
    ): DeviceState =>
        new DeviceState(thermalStatus, headroom, isThermalHeadroomMeasured, false, false, isPowerSaverActive, 1.0, null);

    it('pauses gentle for the full duration of the last job', () => {
        expect(dutyCyclePause.getPauseAfter(Pace.Gentle, 20000, stateOf(ThermalStatus.Nominal, null, false))).toBe(20000);
    });

    it('pauses normal for a tenth of the last job on a warm measured headroom', () => {
        expect(dutyCyclePause.getPauseAfter(Pace.Normal, 20000, stateOf(ThermalStatus.Nominal, 0.65, true))).toBe(2000);
    });

    it('waits no normal pause on a cold measured device (Android)', () => {
        expect(dutyCyclePause.getPauseAfter(Pace.Normal, 20000, stateOf(ThermalStatus.Nominal, 0.5, true))).toBe(0);
    });

    it('an unknown device state owes the full pause, never the cold zero', () => {
        expect(dutyCyclePause.getPauseAfter(Pace.Normal, 20000, null)).toBe(2000);
        expect(dutyCyclePause.getPauseAfter(Pace.Gentle, 20000, null)).toBe(20000);
        expect(dutyCyclePause.getFullPauseAfter(Pace.Normal, 20000)).toBe(2000);
        expect(dutyCyclePause.getFullPauseAfter(Pace.Gentle, 60000)).toBe(DutyCyclePauseCalculator.MAX_PAUSE_MS);
        expect(dutyCyclePause.getFullPauseAfter(Pace.Full, 20000)).toBe(0);
    });

    it('waits no normal pause on a cold estimate-only device (iOS)', () => {
        // the iOS estimate is never measured: the headroom leg cannot bind
        expect(dutyCyclePause.getPauseAfter(Pace.Normal, 20000, stateOf(ThermalStatus.Nominal, 0.0, false))).toBe(0);
    });

    it('waits no normal pause at the exact release threshold', () => {
        expect(dutyCyclePause.getPauseAfter(Pace.Normal, 20000, stateOf(ThermalStatus.Nominal, 0.6, true))).toBe(0);
    });

    it('keeps the tenth on a measured headroom past the release threshold', () => {
        expect(dutyCyclePause.getPauseAfter(Pace.Normal, 20000, stateOf(ThermalStatus.Nominal, 0.61, true))).toBe(2000);
    });

    it('keeps the tenth under a power saver even at nominal thermal', () => {
        expect(dutyCyclePause.getPauseAfter(Pace.Normal, 20000, stateOf(ThermalStatus.Nominal, null, false, true))).toBe(2000);
    });

    it('keeps the tenth on a non-nominal thermal even on an unknown headroom', () => {
        expect(dutyCyclePause.getPauseAfter(Pace.Normal, 20000, stateOf(ThermalStatus.Light, null, false))).toBe(2000);
    });

    it('caps the pause at MAX_PAUSE_MS', () => {
        expect(dutyCyclePause.getPauseAfter(Pace.Gentle, 60000, stateOf(ThermalStatus.Nominal, null, false))).toBe(
            DutyCyclePauseCalculator.MAX_PAUSE_MS,
        );
    });

    it('never waits on full', () => {
        expect(dutyCyclePause.getPauseAfter(Pace.Full, 20000, stateOf(ThermalStatus.Nominal, null, false))).toBe(0);
    });

    it('never waits on paused', () => {
        expect(dutyCyclePause.getPauseAfter(Pace.Paused, 20000, stateOf(ThermalStatus.Nominal, null, false))).toBe(0);
    });
});
