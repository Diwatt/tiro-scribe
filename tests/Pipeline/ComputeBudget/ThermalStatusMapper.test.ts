import { ThermalStatusLevel } from 'device-status';
import { ThermalStatusMapper } from '@/Pipeline/ComputeBudget/ThermalStatusMapper';
import { ThermalStatus } from '@/Pipeline/ComputeBudget/ThermalStatus';

describe('ThermalStatusMapper', () => {
    it('maps every module level onto its pipeline status', () => {
        expect(ThermalStatusMapper.map(ThermalStatusLevel.Nominal)).toBe(ThermalStatus.Nominal);
        expect(ThermalStatusMapper.map(ThermalStatusLevel.Light)).toBe(ThermalStatus.Light);
        expect(ThermalStatusMapper.map(ThermalStatusLevel.Moderate)).toBe(ThermalStatus.Moderate);
        expect(ThermalStatusMapper.map(ThermalStatusLevel.Severe)).toBe(ThermalStatus.Severe);
        expect(ThermalStatusMapper.map(ThermalStatusLevel.Critical)).toBe(ThermalStatus.Critical);
        expect(ThermalStatusMapper.map(ThermalStatusLevel.Shutdown)).toBe(ThermalStatus.Shutdown);
    });

    it('throws for a level outside the known codes', () => {
        expect(() => ThermalStatusMapper.map(99 as ThermalStatusLevel)).toThrow(`No pipeline thermal status maps the module level 99`);
    });
});
