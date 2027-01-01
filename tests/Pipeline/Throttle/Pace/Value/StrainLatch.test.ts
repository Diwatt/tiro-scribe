import { DeviceState } from '@/Pipeline/DeviceState/Value/DeviceState';
import { PowerReading } from '@/Pipeline/DeviceState/Value/PowerReading';
import { ThermalReading } from '@/Pipeline/DeviceState/Value/ThermalReading';
import { ThermalStatus } from '@/Pipeline/DeviceState/Value/ThermalStatus';
import { StrainLatch } from '@/Pipeline/Throttle/Pace/Value/StrainLatch';

const stateOf = (
    headroom: number | null,
    isThermalHeadroomMeasured: boolean,
): DeviceState =>
    new DeviceState(
        new ThermalReading(ThermalStatus.Nominal, headroom, isThermalHeadroomMeasured),
        new PowerReading(false, false, 1.0),
        false,
        null,
    );

describe('StrainLatch', () => {
    it('starts released and never engages on an unmeasured headroom', () => {
        const latch = StrainLatch.released().withReading(stateOf(0.9, false));

        expect(latch.isEngaged).toBe(false);
    });

    it('keeps released below the downgrade threshold and at the exact threshold', () => {
        expect(StrainLatch.released().withReading(stateOf(0.1, true)).isEngaged).toBe(false);
        expect(StrainLatch.released().withReading(stateOf(0.8, true)).isEngaged).toBe(false);
    });

    it('engages past the downgrade threshold', () => {
        expect(StrainLatch.released().withReading(stateOf(0.81, true)).isEngaged).toBe(true);
    });

    it('holds the engagement through the hysteresis band', () => {
        const engaged = StrainLatch.released().withReading(stateOf(0.9, true));

        expect(engaged.withReading(stateOf(0.75, true)).isEngaged).toBe(true);
    });

    it('releases at the release threshold and keeps it released in the band', () => {
        const engaged = StrainLatch.released().withReading(stateOf(0.9, true));
        const released = engaged.withReading(stateOf(0.7, true));

        expect(released.isEngaged).toBe(false);
        expect(released.withReading(stateOf(0.75, true)).isEngaged).toBe(false);
    });

    it('stays released on the measured Pixel 10a profile (nominal, 0.74)', () => {
        expect(StrainLatch.released().withReading(stateOf(0.74, true)).isEngaged).toBe(false);
    });

    it('resets the latch when a state arrives without a measured headroom', () => {
        const engaged = StrainLatch.released().withReading(stateOf(0.9, true));
        const reset = engaged.withReading(stateOf(0.4, false));

        expect(reset.isEngaged).toBe(false);
        expect(reset.withReading(stateOf(0.75, true)).isEngaged).toBe(false);
    });
});
