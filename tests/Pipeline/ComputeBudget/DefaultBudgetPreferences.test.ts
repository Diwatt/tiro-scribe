import { DefaultBudgetPreferences } from '@/Pipeline/ComputeBudget/DefaultBudgetPreferences';

describe('DefaultBudgetPreferences', () => {
    it('ships Gentle during a recording disabled', () => {
        const preferences = new DefaultBudgetPreferences();

        expect(preferences.isGentleDuringRecordingEnabled()).toBe(false);
    });
});
