import { Debt } from '@/Pipeline/Throttle/Cooldown/Value/Debt';

describe('Debt', () => {
    it('owes nothing when none', () => {
        expect(Debt.none().getRemainingMs(5000)).toBe(0);
    });

    it('only charges its remaining part, and nothing once the time went by', () => {
        const debt = Debt.until(30000);

        expect(debt.getRemainingMs(0)).toBe(30000);
        expect(debt.getRemainingMs(12000)).toBe(18000);
        expect(debt.getRemainingMs(30000)).toBe(0);
        expect(debt.getRemainingMs(95000)).toBe(0);
    });

    it('never starts before zero', () => {
        expect(Debt.until(-5000).untilMs).toBe(0);
    });
});
