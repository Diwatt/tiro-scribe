import { DeviceState } from '@/Pipeline/DeviceState/Value/DeviceState';
import { PowerReading } from '@/Pipeline/DeviceState/Value/PowerReading';
import { ThermalReading } from '@/Pipeline/DeviceState/Value/ThermalReading';
import { ThermalStatus } from '@/Pipeline/DeviceState/Value/ThermalStatus';
import { Calculator } from '@/Pipeline/Throttle/Cooldown/Calculator';
import { Pace } from '@/Pipeline/Throttle/Pace/Value/Pace';

const stateOf = (
    thermalStatus: ThermalStatus,
    headroom: number | null,
    isThermalHeadroomMeasured: boolean,
    isPowerSaverActive = false,
): DeviceState =>
    new DeviceState(
        new ThermalReading(thermalStatus, headroom, isThermalHeadroomMeasured),
        new PowerReading(false, isPowerSaverActive, 1.0),
        false,
        null,
    );

describe('Calculator', () => {
    const calculator = new Calculator();

    it('owes gentle half the duration of the last job', () => {
        const cooldown = calculator.compute(Pace.Gentle, 20000, stateOf(ThermalStatus.Nominal, null, false), 0.1);

        expect(cooldown.factor).toBe(Calculator.GENTLE_FACTOR);
        expect(cooldown.durationMs).toBe(10000);
    });

    it('owes normal the learned ratio on a warm measured headroom', () => {
        expect(calculator.compute(Pace.Normal, 20000, stateOf(ThermalStatus.Nominal, 0.75, true), 0.1).durationMs).toBe(2000);
        expect(calculator.compute(Pace.Normal, 20000, stateOf(ThermalStatus.Nominal, 0.75, true), 0.3).durationMs).toBe(6000);
    });

    it('never drops a gentle cooldown under half the last job, whatever the learned ratio', () => {
        const cooldown = calculator.compute(Pace.Gentle, 20000, stateOf(ThermalStatus.Nominal, null, false), 0.3);

        expect(cooldown.factor).toBe(Calculator.GENTLE_FACTOR);
        expect(cooldown.durationMs).toBe(10000);
    });

    it('owes no normal cooldown on a cold measured device (Android)', () => {
        const cooldown = calculator.compute(Pace.Normal, 20000, stateOf(ThermalStatus.Nominal, 0.5, true), 0.1);

        expect(cooldown.factor).toBe(0);
        expect(cooldown.durationMs).toBe(0);
    });

    it('the full cooldown of a pace ignores any learned ratio and never waits on full', () => {
        expect(calculator.computeFull(Pace.Normal, 20000).durationMs).toBe(2000);
        expect(calculator.computeFull(Pace.Normal, 20000).factor).toBe(Calculator.NORMAL_FACTOR);
        expect(calculator.computeFull(Pace.Gentle, 20000).durationMs).toBe(10000);
        expect(calculator.computeFull(Pace.Gentle, 20000).factor).toBe(Calculator.GENTLE_FACTOR);
        expect(calculator.computeFull(Pace.Gentle, 60000).durationMs).toBe(Calculator.MAX_DURATION_MS);
        expect(calculator.computeFull(Pace.Full, 20000).durationMs).toBe(0);
    });

    it('owes no normal cooldown on a cold estimate-only device (iOS)', () => {
        expect(calculator.compute(Pace.Normal, 20000, stateOf(ThermalStatus.Nominal, 0.0, false), 0.1).durationMs).toBe(0);
    });

    it('owes no normal cooldown at the exact release threshold', () => {
        expect(calculator.compute(Pace.Normal, 20000, stateOf(ThermalStatus.Nominal, 0.7, true), 0.1).durationMs).toBe(0);
    });

    it('keeps the learned ratio past the release threshold', () => {
        expect(calculator.compute(Pace.Normal, 20000, stateOf(ThermalStatus.Nominal, 0.71, true), 0.1).durationMs).toBe(2000);
    });

    it('keeps the learned ratio under a power saver even at nominal thermal', () => {
        expect(calculator.compute(Pace.Normal, 20000, stateOf(ThermalStatus.Nominal, null, false, true), 0.1).durationMs).toBe(2000);
    });

    it('keeps the learned ratio on a non-nominal thermal even on an unknown headroom', () => {
        expect(calculator.compute(Pace.Normal, 20000, stateOf(ThermalStatus.Light, null, false), 0.1).durationMs).toBe(2000);
    });

    it('caps the cooldown at MAX_DURATION_MS', () => {
        expect(calculator.compute(Pace.Gentle, 60000, stateOf(ThermalStatus.Nominal, null, false), 0.1).durationMs).toBe(
            Calculator.MAX_DURATION_MS,
        );
    });

    it('never waits on full nor on paused', () => {
        expect(calculator.compute(Pace.Full, 20000, stateOf(ThermalStatus.Nominal, null, false), 0.1).durationMs).toBe(0);
        expect(calculator.compute(Pace.Paused, 20000, stateOf(ThermalStatus.Nominal, null, false), 0.1).durationMs).toBe(0);
    });

    it('delegates an unknown reading to the full cooldown of the pace', () => {
        const cooldown = calculator.compute(Pace.Gentle, 60000, DeviceState.unknown(), 0.1);

        expect(cooldown.factor).toBe(Calculator.GENTLE_FACTOR);
        expect(cooldown.durationMs).toBe(Calculator.MAX_DURATION_MS);
    });
});
