import { DeviceState } from '@/Pipeline/DeviceState/Value/DeviceState';
import { PowerReading } from '@/Pipeline/DeviceState/Value/PowerReading';
import { ThermalReading } from '@/Pipeline/DeviceState/Value/ThermalReading';
import { ThermalStatus } from '@/Pipeline/DeviceState/Value/ThermalStatus';
import { StepKey } from '@/Entity/Value/StepKey';
import { FinishedStepJob } from '@/Pipeline/Orchestration/Value/FinishedStepJob';
import { BrakeDetector } from '@/Pipeline/Throttle/Cooldown/BrakeDetector';
import { PassAccumulator } from '@/Pipeline/Throttle/Cooldown/PassAccumulator';
import { Observation } from '@/Pipeline/Throttle/Cooldown/Value/Observation';
import { RatioChangeReason } from '@/Pipeline/Throttle/Cooldown/Value/RatioChangeReason';

interface StateOverrides {
    thermalStatus?: ThermalStatus;
    thermalHeadroom?: number | null;
    isThermalHeadroomMeasured?: boolean;
    isPowerSaverActive?: boolean;
}

const stateOf = (overrides: StateOverrides = {}): DeviceState =>
    new DeviceState(
        new ThermalReading(overrides.thermalStatus ?? ThermalStatus.Nominal, overrides.thermalHeadroom ?? null, overrides.isThermalHeadroomMeasured ?? false),
        new PowerReading(true, overrides.isPowerSaverActive ?? false, 0.8),
        false,
        null,
    );

const observationOf = (overrides: StateOverrides = {}, hasWaitedForCooling = false): Observation =>
    new Observation(new FinishedStepJob(StepKey.Asr, 1000, true), stateOf(overrides), hasWaitedForCooling);

describe('BrakeDetector', () => {
    const detector = new BrakeDetector();

    it('brakes on a DeviceCooled wait even on a stable reading', () => {
        const accumulator = new PassAccumulator();
        accumulator.setLastThermalStatus(ThermalStatus.Nominal);

        expect(detector.detect(observationOf({}, true), accumulator, false)).toBe(RatioChangeReason.DeviceCooled);
    });

    it('brakes on a thermal rise and then tracks the new plateau', () => {
        const accumulator = new PassAccumulator();
        accumulator.setLastThermalStatus(ThermalStatus.Nominal);

        expect(detector.detect(observationOf({ thermalStatus: ThermalStatus.Light }), accumulator, false)).toBe(
            RatioChangeReason.ThermalRise,
        );
        expect(accumulator.getLastThermalStatus()).toBe(ThermalStatus.Light);
    });

    it('never brakes on a thermal drop', () => {
        const accumulator = new PassAccumulator();
        accumulator.setLastThermalStatus(ThermalStatus.Moderate);

        expect(detector.detect(observationOf({ thermalStatus: ThermalStatus.Nominal }), accumulator, false)).toBeNull();
        expect(accumulator.getLastThermalStatus()).toBe(ThermalStatus.Nominal);
    });

    it('ignores an unknown thermal status in the plateau tracking', () => {
        const accumulator = new PassAccumulator();
        accumulator.setLastThermalStatus(ThermalStatus.Nominal);

        expect(detector.detect(observationOf({ thermalStatus: ThermalStatus.Unknown }), accumulator, false)).toBeNull();
        expect(accumulator.getLastThermalStatus()).toBe(ThermalStatus.Nominal);
    });

    it('brakes on a measured headroom past the strain threshold, never on an estimated one', () => {
        expect(
            detector.detect(observationOf({ thermalHeadroom: 0.81, isThermalHeadroomMeasured: true }), new PassAccumulator(), false),
        ).toBe(RatioChangeReason.HeadroomStrain);
        expect(
            detector.detect(observationOf({ thermalHeadroom: 0.81, isThermalHeadroomMeasured: false }), new PassAccumulator(), false),
        ).toBeNull();
    });

    it('does not brake on the warm Pixel 10a headroom (nominal, 0.74)', () => {
        expect(
            detector.detect(observationOf({ thermalHeadroom: 0.74, isThermalHeadroomMeasured: true }), new PassAccumulator(), false),
        ).toBeNull();
    });

    it('brakes under power saver', () => {
        expect(detector.detect(observationOf({ isPowerSaverActive: true }), new PassAccumulator(), false)).toBe(
            RatioChangeReason.PowerSaver,
        );
    });

    it('brakes on an RTF drift when no earlier signal fires', () => {
        expect(detector.detect(observationOf(), new PassAccumulator(), true)).toBe(RatioChangeReason.RtfDrift);
    });

    it('answers null on a stable reading', () => {
        expect(detector.detect(observationOf(), new PassAccumulator(), false)).toBeNull();
    });
});
