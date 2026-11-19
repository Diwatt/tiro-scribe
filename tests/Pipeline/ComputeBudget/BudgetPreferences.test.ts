import { Container } from '@/Core/Container';
import { BudgetPreferences } from '@/Pipeline/ComputeBudget/Data/BudgetPreferences';

describe('BudgetPreferences', () => {
    it('carries the gentle setting it is created with', () => {
        expect(new BudgetPreferences(false).isGentleDuringRecordingEnabled).toBe(false);
        expect(new BudgetPreferences(true).isGentleDuringRecordingEnabled).toBe(true);
    });

    it('ships Gentle during a recording disabled', () => {
        expect(Container.get(BudgetPreferences).isGentleDuringRecordingEnabled).toBe(false);
    });
});
