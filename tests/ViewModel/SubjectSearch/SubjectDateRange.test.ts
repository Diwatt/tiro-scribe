import { SubjectDateRange } from '@/ViewModel/SubjectSearch/Value/SubjectDateRange';

describe('SubjectDateRange', () => {
    it('reads a single day when both labels match', () => {
        expect(new SubjectDateRange('24 juin', '24 juin').isSingleDay()).toBe(true);
    });

    it('reads a multi-day span when the labels differ', () => {
        expect(new SubjectDateRange('24 juin', '4 nov. 2026').isSingleDay()).toBe(false);
    });
});
