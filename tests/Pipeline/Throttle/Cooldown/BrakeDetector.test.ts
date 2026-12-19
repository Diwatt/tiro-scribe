import { DeviceState } from '@/Pipeline/DeviceState/Value/DeviceState';
import { ThermalStatus } from '@/Pipeline/DeviceState/Value/ThermalStatus';
import { StepKey } from '@/Entity/StepKey';
import { FinishedStepJob } from '@/Pipeline/Orchestration/Value/FinishedStepJob';
import { BrakeDetector } from '@/Pipeline/Throttle/Cooldown/BrakeDetector';
import { PassTally } from '@/Pipeline/Throttle/Cooldown/PassTally';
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
        overrides.thermalStatus ?? ThermalStatus.Nominal,
        overrides.thermalHeadroom ?? null,
        overrides.isThermalHeadroomMeasured ?? false,
        false,
        true,
        overrides.isPowerSaverActive ?? false,
        0.8,
        null,
    );

const observationOf = (overrides: StateOverrides = {}, hasWaitedForCooling = false): Observation =>
    new Observation(new FinishedStepJob(StepKey.Asr, 1000, true), stateOf(overrides), hasWaitedForCooling);

describe('BrakeDetector', () => {
    const detector = new BrakeDetector();

    it('brakes on a DeviceCooled wait even on a stable reading', () => {
        const tally = new PassTally();
        tally.setLastThermalStatus(ThermalStatus.Nominal);

        expect(detector.detect(observationOf({}, true), tally, false)).toBe(RatioChangeReason.DeviceCooled);
    });

    it('brakes on a thermal rise and then tracks the new plateau', () => {
        const tally = new PassTally();
        tally.setLastThermalStatus(ThermalStatus.Nominal);

        expect(detector.detect(observationOf({ thermalStatus: ThermalStatus.Light }), tally, false)).toBe(
            RatioChangeReason.ThermalRise,
        );
        expect(tally.getLastThermalStatus()).toBe(ThermalStatus.Light);
    });

    it('never brakes on a thermal drop', () => {
        const tally = new PassTally();
        tally.setLastThermalStatus(ThermalStatus.Moderate);

        expect(detector.detect(observationOf({ thermalStatus: ThermalStatus.Nominal }), tally, false)).toBeNull();
        expect(tally.getLastThermalStatus()).toBe(ThermalStatus.Nominal);
    });

    it('ignores an unknown thermal status in the plateau tracking', () => {
        const tally = new PassTally();
        tally.setLastThermalStatus(ThermalStatus.Nominal);

        expect(detector.detect(observationOf({ thermalStatus: ThermalStatus.Unknown }), tally, false)).toBeNull();
        expect(tally.getLastThermalStatus()).toBe(ThermalStatus.Nominal);
    });

    it('brakes on a measured headroom past the strain threshold, never on an estimated one', () => {
        expect(
            detector.detect(observationOf({ thermalHeadroom: 0.8, isThermalHeadroomMeasured: true }), new PassTally(), false),
        ).toBe(RatioChangeReason.HeadroomStrain);
        expect(
            detector.detect(observationOf({ thermalHeadroom: 0.8, isThermalHeadroomMeasured: false }), new PassTally(), false),
        ).toBeNull();
    });

    it('brakes under power saver', () => {
        expect(detector.detect(observationOf({ isPowerSaverActive: true }), new PassTally(), false)).toBe(
            RatioChangeReason.PowerSaver,
        );
    });

    it('brakes on an RTF drift when no earlier signal fires', () => {
        expect(detector.detect(observationOf(), new PassTally(), true)).toBe(RatioChangeReason.RtfDrift);
    });

    it('answers null on a stable reading', () => {
        expect(detector.detect(observationOf(), new PassTally(), false)).toBeNull();
    });
});
