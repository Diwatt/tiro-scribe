import { DateRange } from '@/ViewModel/PatientSearch/Value/DateRange';

describe('DateRange', () => {
    it('reads a single day when both labels match', () => {
        expect(new DateRange('24 juin', '24 juin').isSingleDay()).toBe(true);
    });

    it('reads a multi-day span when the labels differ', () => {
        expect(new DateRange('24 juin', '4 nov. 2026').isSingleDay()).toBe(false);
    });
});
