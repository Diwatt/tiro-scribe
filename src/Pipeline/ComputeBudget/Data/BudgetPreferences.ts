import { Container } from '@/Core/Container';

/**
 * BudgetPreferences - the user-facing settings the throttle policy reads,
 * shipped as a value: Gentle during a recording is disabled until the
 * activation criterion is validated on the target device (a real ten-minute
 * recording under a Gentle treatment with zero missing samples). The settings
 * UI builds its own BudgetPreferences over this decision.
 */
export class BudgetPreferences {
    public constructor(public readonly isGentleDuringRecordingEnabled: boolean) {}
}

Container.register(BudgetPreferences, () => new BudgetPreferences(false));
