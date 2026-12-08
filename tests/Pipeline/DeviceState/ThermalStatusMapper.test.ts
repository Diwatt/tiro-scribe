import { ThermalStatusLevel } from 'device-status';
import { ThermalStatusMapper } from '@/Pipeline/DeviceState/ThermalStatusMapper';
import { ThermalStatus } from '@/Pipeline/DeviceState/Value/ThermalStatus';

describe('ThermalStatusMapper', () => {
    it('maps every module level onto its pipeline status', () => {
        expect(ThermalStatusMapper.toThermalStatus(ThermalStatusLevel.Nominal)).toBe(ThermalStatus.Nominal);
        expect(ThermalStatusMapper.toThermalStatus(ThermalStatusLevel.Light)).toBe(ThermalStatus.Light);
        expect(ThermalStatusMapper.toThermalStatus(ThermalStatusLevel.Moderate)).toBe(ThermalStatus.Moderate);
        expect(ThermalStatusMapper.toThermalStatus(ThermalStatusLevel.Severe)).toBe(ThermalStatus.Severe);
        expect(ThermalStatusMapper.toThermalStatus(ThermalStatusLevel.Critical)).toBe(ThermalStatus.Critical);
        expect(ThermalStatusMapper.toThermalStatus(ThermalStatusLevel.Shutdown)).toBe(ThermalStatus.Shutdown);
    });

    it('throws for a level outside the known codes', () => {
        expect(() => ThermalStatusMapper.toThermalStatus(99 as ThermalStatusLevel)).toThrow(`No pipeline thermal status maps the module level 99`);
    });

    it('orders the statuses by severity for the drop comparisons', () => {
        expect(ThermalStatusMapper.isColderThan(ThermalStatus.Nominal, ThermalStatus.Light)).toBe(true);
        expect(ThermalStatusMapper.isColderThan(ThermalStatus.Light, ThermalStatus.Light)).toBe(false);
        expect(ThermalStatusMapper.isColderThan(ThermalStatus.Moderate, ThermalStatus.Light)).toBe(false);
        expect(ThermalStatusMapper.isColderThan(ThermalStatus.Nominal, ThermalStatus.Shutdown)).toBe(true);
        expect(ThermalStatusMapper.isColderThan(ThermalStatus.Shutdown, ThermalStatus.Critical)).toBe(false);
    });
});
