import { Container } from '@/Core/Container';
import type { SchedulerClock } from './SchedulerClock';

/**
 * SystemSchedulerClock - the real SchedulerClock over the system monotonic
 * clock and a settled timeout.
 */
export class SystemSchedulerClock implements SchedulerClock {
    public nowMs(): number {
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

Container.register(SystemSchedulerClock, () => new SystemSchedulerClock());
