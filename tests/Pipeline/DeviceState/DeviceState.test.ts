import { DeviceMemory } from '../../../src/Pipeline/DeviceState/Value/DeviceMemory';
import { DeviceState } from '../../../src/Pipeline/DeviceState/Value/DeviceState';
import { ThermalStatus } from '../../../src/Pipeline/DeviceState/Value/ThermalStatus';

const stateOf = (): DeviceState =>
    new DeviceState(
        ThermalStatus.Moderate,
        0.4,
        true,
        false,
        false,
        false,
        0.8,
        new DeviceMemory(4_000, 8_000, false, false),
    );

describe(DeviceState, () => {
    it('answers the available RAM in megabytes, rounded', () => {
        const state = new DeviceState(
            ThermalStatus.Nominal,
            null,
            false,
            false,
            true,
            false,
            null,
            new DeviceMemory(3_400_000_000, 8_000_000_000, false, false),
        );

        expect(state.getAvailableRamMb()).toBe(3400);
    });

    it('answers null RAM where the platform could not answer', () => {
        const state = new DeviceState(ThermalStatus.Nominal, null, false, false, true, false, null, null);

        expect(state.getAvailableRamMb()).toBeNull();
    });
    it('is cold at or under the measured release threshold and warm above it', () => {
        const cold = new DeviceState(ThermalStatus.Nominal, 0.7, true, false, false, false, 0.8, null);
        const warm = new DeviceState(ThermalStatus.Nominal, 0.71, true, false, false, false, 0.8, null);

        expect(cold.isCold()).toBe(true);
        expect(warm.isCold()).toBe(false);
    });

    it('keeps the measured Pixel 10a headroom warm and below the downgrade threshold', () => {
        const pixel = new DeviceState(ThermalStatus.Nominal, 0.74, true, false, false, false, 0.3, null);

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
