import { Container } from '@/Core/Container';
import type { BudgetPreferences } from './BudgetPreferences';

/**
 * DefaultBudgetPreferences - the BudgetPreferences implementation until the
 * user-facing setting exists: Gentle during a recording ships disabled, and
 * only the measured device criterion (a real ten-minute recording with zero
 * missing samples) can flip it on. The settings UI wires its own
 * BudgetPreferences over this decision.
 */
export class DefaultBudgetPreferences implements BudgetPreferences {
    public isGentleDuringRecordingEnabled(): boolean {
        return false;
    }
}

Container.register(DefaultBudgetPreferences, () => new DefaultBudgetPreferences());
