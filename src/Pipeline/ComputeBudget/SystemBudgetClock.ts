import { Container } from '@/Core/Container';
import type { BudgetClock } from './BudgetClock';

/**
 * SystemBudgetClock - the real BudgetClock over the system monotonic
 * clock and a settled timeout.
 */
export class SystemBudgetClock implements BudgetClock {
    public getNowMs(): number {
        return Date.now();
    }

    public wait(durationMs: number): Promise<void> {
        if (durationMs <= 0) {
            return Promise.resolve();
        }

        return new Promise((resolve) => {
            setTimeout(resolve, durationMs);
        });
    }
}

Container.register(SystemBudgetClock, () => new SystemBudgetClock());
