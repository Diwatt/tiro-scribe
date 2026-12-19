import { ThermalStatus } from '@/Pipeline/DeviceState/Value/ThermalStatus';
import { GrantedRegime } from '@/Pipeline/Throttle/Pace/Value/GrantedRegime';
import { Pace } from '@/Pipeline/Throttle/Pace/Value/Pace';

describe('GrantedRegime', () => {
    it('equals another regime with the same plateau and pace', () => {
        const regime = new GrantedRegime(ThermalStatus.Nominal, Pace.Normal);

        expect(regime.equals(new GrantedRegime(ThermalStatus.Nominal, Pace.Normal))).toBe(true);
    });

    it('differs on the thermal plateau', () => {
        const regime = new GrantedRegime(ThermalStatus.Nominal, Pace.Normal);

        expect(regime.equals(new GrantedRegime(ThermalStatus.Light, Pace.Normal))).toBe(false);
    });

    it('differs on the pace', () => {
        const regime = new GrantedRegime(ThermalStatus.Nominal, Pace.Normal);

        expect(regime.equals(new GrantedRegime(ThermalStatus.Nominal, Pace.Gentle))).toBe(false);
    });
});
