import { DeviceMemory } from '../../../src/Pipeline/DeviceState/Value/DeviceMemory';
import { DeviceState } from '../../../src/Pipeline/DeviceState/Value/DeviceState';
import { PowerReading } from '../../../src/Pipeline/DeviceState/Value/PowerReading';
import { ThermalReading } from '../../../src/Pipeline/DeviceState/Value/ThermalReading';
import { ThermalStatus } from '../../../src/Pipeline/DeviceState/Value/ThermalStatus';

const stateOf = (): DeviceState =>
    new DeviceState(
        new ThermalReading(ThermalStatus.Moderate, 0.4, true),
        new PowerReading(false, false, 0.8),
        false,
        new DeviceMemory(4_000, 8_000, false, false),
    );

describe(DeviceState, () => {
    it('answers the available RAM in megabytes, rounded', () => {
        const state = new DeviceState(
            new ThermalReading(ThermalStatus.Nominal, null, false),
            new PowerReading(true, false, null),
            false,
            new DeviceMemory(3_400_000_000, 8_000_000_000, false, false),
        );

        expect(state.getAvailableRamMb()).toBe(3400);
    });

    it('answers null RAM where the platform could not answer', () => {
        const state = new DeviceState(
            new ThermalReading(ThermalStatus.Nominal, null, false),
            new PowerReading(true, false, null),
            false,
            null,
        );

        expect(state.getAvailableRamMb()).toBeNull();
    });
    it('is cold at or under the measured release threshold and warm above it', () => {
        const cold = new DeviceState(
            new ThermalReading(ThermalStatus.Nominal, 0.7, true),
            new PowerReading(false, false, 0.8),
            false,
            null,
        );
        const warm = new DeviceState(
            new ThermalReading(ThermalStatus.Nominal, 0.71, true),
            new PowerReading(false, false, 0.8),
            false,
            null,
        );

        expect(cold.isCold()).toBe(true);
        expect(warm.isCold()).toBe(false);
    });

    it('keeps the measured Pixel 10a headroom warm and below the downgrade threshold', () => {
        const pixel = new DeviceState(
            new ThermalReading(ThermalStatus.Nominal, 0.74, true),
            new PowerReading(false, false, 0.3),
            false,
            null,
        );

        expect(pixel.isCold()).toBe(false);
        expect(pixel.thermalHeadroom).toBeLessThan(DeviceState.HEADROOM_DOWNGRADE_THRESHOLD);
        expect(pixel.thermalHeadroom).toBeGreaterThan(DeviceState.HEADROOM_RELEASE_THRESHOLD);
    });

    it('an unknown thermal status is neither cold, nor light-or-worse, nor severe', () => {
        const unknown = DeviceState.unknown();

        expect(unknown.isCold()).toBe(false);
        expect(unknown.isThermalLightOrWorse()).toBe(false);
        expect(unknown.isThermalSevereOrWorse()).toBe(false);
    });

    it('withThermalStatus moves the thermal status only', () => {
        const simulated = stateOf().withThermalStatus(ThermalStatus.Severe);

        expect(simulated.thermalStatus).toBe(ThermalStatus.Severe);
        expect(simulated.thermalHeadroom).toBe(0.4);
        expect(simulated.isThermalHeadroomMeasured).toBe(true);
        expect(simulated.isCharging).toBe(false);
        expect(simulated.batteryLevel).toBe(0.8);
    });

    it('withBatteryLevel moves the battery level only', () => {
        const simulated = stateOf().withBatteryLevel(0.2);

        expect(simulated.batteryLevel).toBe(0.2);
        expect(simulated.thermalStatus).toBe(ThermalStatus.Moderate);
        expect(simulated.isCharging).toBe(false);
        expect(simulated.memory).not.toBeNull();
    });

    it('withCharging moves the charging signal only', () => {
        const simulated = stateOf().withCharging(true);

        expect(simulated.isCharging).toBe(true);
        expect(simulated.batteryLevel).toBe(0.8);
        expect(simulated.isPowerSaverActive).toBe(false);
    });

    it('keeps the original reading untouched', () => {
        const original = stateOf();

        original.withThermalStatus(ThermalStatus.Severe);

        expect(original.thermalStatus).toBe(ThermalStatus.Moderate);
    });
});
