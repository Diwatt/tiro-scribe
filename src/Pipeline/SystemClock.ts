import { Container } from '@/Core/Container';
import type { Clock } from './Clock';

/**
 * SystemClock - the real Clock: wall time for now(), a settled timeout for
 * sleep(). The same instance serves the worker's measurements and the
 * budgets' waits.
 */
export class SystemClock implements Clock {
    public now(): number {
        return Date.now();
    }

    public sleep(durationMs: number): Promise<void> {
        if (durationMs <= 0) {
            return Promise.resolve();
        }

        return new Promise((resolve) => {
            setTimeout(resolve, durationMs);
        });
    }
}

Container.register(SystemClock, () => new SystemClock());
