import { ThermalStatus } from '@/Pipeline/DeviceState/Value/ThermalStatus';
import { GrantedThermalPace } from '@/Pipeline/Throttle/Pace/Value/GrantedThermalPace';
import { Pace } from '@/Pipeline/Throttle/Pace/Value/Pace';

describe('GrantedThermalPace', () => {
    it('equals another thermal pace with the same plateau and pace', () => {
        const thermalPace = new GrantedThermalPace(ThermalStatus.Nominal, Pace.Normal);

        expect(thermalPace.equals(new GrantedThermalPace(ThermalStatus.Nominal, Pace.Normal))).toBe(true);
    });

    it('differs on the thermal plateau', () => {
        const thermalPace = new GrantedThermalPace(ThermalStatus.Nominal, Pace.Normal);

        expect(thermalPace.equals(new GrantedThermalPace(ThermalStatus.Light, Pace.Normal))).toBe(false);
    });

    it('differs on the pace', () => {
        const thermalPace = new GrantedThermalPace(ThermalStatus.Nominal, Pace.Normal);

        expect(thermalPace.equals(new GrantedThermalPace(ThermalStatus.Nominal, Pace.Gentle))).toBe(false);
    });
});
