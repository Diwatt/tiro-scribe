import { ThermalStatus } from '../src/ThermalStatus';
import { ThermalStatusLevel } from '../src/ThermalStatusLevel';

describe('ThermalStatus', () => {
    it('keeps a measured headroom and flags it as measured', () => {
        const status = ThermalStatus.create(ThermalStatusLevel.Moderate, 0.42);

        expect(status.level).toBe(ThermalStatusLevel.Moderate);
        expect(status.headroom).toBe(0.42);
        expect(status.isHeadroomMeasured).toBe(true);
    });

    it('estimates the headroom from the level when no measurement exists', () => {
        const status = ThermalStatus.create(ThermalStatusLevel.Moderate, null);

        expect(status.headroom).toBe(0.7);
        expect(status.isHeadroomMeasured).toBe(false);
    });

    it('covers every level with an estimate', () => {
        expect(ThermalStatus.create(ThermalStatusLevel.Nominal, null).headroom).toBe(0.0);
        expect(ThermalStatus.create(ThermalStatusLevel.Light, null).headroom).toBe(0.4);
        expect(ThermalStatus.create(ThermalStatusLevel.Moderate, null).headroom).toBe(0.7);
        expect(ThermalStatus.create(ThermalStatusLevel.Severe, null).headroom).toBe(1.0);
        expect(ThermalStatus.create(ThermalStatusLevel.Critical, null).headroom).toBe(1.0);
        expect(ThermalStatus.create(ThermalStatusLevel.Shutdown, null).headroom).toBe(1.0);
    });

    it('isAtOrAbove is true at the threshold level', () => {
        expect(ThermalStatus.create(ThermalStatusLevel.Moderate, null).isAtOrAbove(ThermalStatusLevel.Moderate)).toBe(true);
    });

    it('isAtOrAbove is false below the threshold level', () => {
        expect(ThermalStatus.create(ThermalStatusLevel.Light, null).isAtOrAbove(ThermalStatusLevel.Moderate)).toBe(false);
    });

    it('isSevereOrWorse is true for Severe, Critical and Shutdown', () => {
        expect(ThermalStatus.create(ThermalStatusLevel.Severe, null).isSevereOrWorse()).toBe(true);
        expect(ThermalStatus.create(ThermalStatusLevel.Critical, null).isSevereOrWorse()).toBe(true);
        expect(ThermalStatus.create(ThermalStatusLevel.Shutdown, null).isSevereOrWorse()).toBe(true);
    });

    it('isSevereOrWorse is false below Severe', () => {
        expect(ThermalStatus.create(ThermalStatusLevel.Moderate, null).isSevereOrWorse()).toBe(false);
    });

    it('hasHeadroomAbove is true strictly above the threshold', () => {
        expect(ThermalStatus.create(ThermalStatusLevel.Moderate, 0.9).hasHeadroomAbove(0.35)).toBe(true);
    });

    it('hasHeadroomAbove is false at or below the threshold', () => {
        expect(ThermalStatus.create(ThermalStatusLevel.Moderate, 0.35).hasHeadroomAbove(0.35)).toBe(false);
        expect(ThermalStatus.create(ThermalStatusLevel.Moderate, 0.1).hasHeadroomAbove(0.35)).toBe(false);
    });
});
