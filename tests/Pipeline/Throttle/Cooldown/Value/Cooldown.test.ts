import { Cooldown } from '@/Pipeline/Throttle/Cooldown/Value/Cooldown';

describe('Cooldown', () => {
    it('carries the factor and the duration of one rest', () => {
        const cooldown = new Cooldown(0.5, 10000);

        expect(cooldown.factor).toBe(0.5);
        expect(cooldown.durationMs).toBe(10000);
    });
});
