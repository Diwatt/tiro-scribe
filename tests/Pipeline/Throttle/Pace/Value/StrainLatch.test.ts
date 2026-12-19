import { DeviceState } from '@/Pipeline/DeviceState/Value/DeviceState';
import { ThermalStatus } from '@/Pipeline/DeviceState/Value/ThermalStatus';
import { StrainLatch } from '@/Pipeline/Throttle/Pace/Value/StrainLatch';

const stateOf = (
    headroom: number | null,
    isThermalHeadroomMeasured: boolean,
): DeviceState =>
    new DeviceState(ThermalStatus.Nominal, headroom, isThermalHeadroomMeasured, false, false, false, 1.0, null);

describe('StrainLatch', () => {
    it('starts released and never engages on an unmeasured headroom', () => {
        const latch = StrainLatch.released().withReading(stateOf(0.9, false));

        expect(latch.isEngaged).toBe(false);
    });

    it('keeps the pace below the downgrade threshold and at the exact threshold', () => {
        expect(StrainLatch.released().withReading(stateOf(0.1, true)).isEngaged).toBe(false);
        expect(StrainLatch.released().withReading(stateOf(0.7, true)).isEngaged).toBe(false);
    });

    it('engages past the downgrade threshold', () => {
        expect(StrainLatch.released().withReading(stateOf(0.71, true)).isEngaged).toBe(true);
    });

    it('holds the engagement through the hysteresis band', () => {
        const engaged = StrainLatch.released().withReading(stateOf(0.9, true));

        expect(engaged.withReading(stateOf(0.65, true)).isEngaged).toBe(true);
    });

    it('releases at the release threshold and keeps it released in the band', () => {
        const engaged = StrainLatch.released().withReading(stateOf(0.9, true));
        const released = engaged.withReading(stateOf(0.6, true));

        expect(released.isEngaged).toBe(false);
        expect(released.withReading(stateOf(0.65, true)).isEngaged).toBe(false);
    });

    it('resets the latch when a state arrives without a measured headroom', () => {
        const engaged = StrainLatch.released().withReading(stateOf(0.9, true));
        const reset = engaged.withReading(stateOf(0.4, false));

        expect(reset.isEngaged).toBe(false);
        expect(reset.withReading(stateOf(0.65, true)).isEngaged).toBe(false);
    });
});
