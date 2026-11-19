import { Container } from '@/Core/Container';
import type { BudgetClock } from './BudgetClock';

/**
 * SystemBudgetClock - the real BudgetClock over a settled timeout. The same
 * instance also measures the unit durations as the worker's WorkerClock, which
 * is why it carries getNowMs even though the budget itself only waits.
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
