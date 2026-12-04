import { Container } from '@/Core/Container';
import type { Clock } from './Clock';

/**
 * SystemClock - the real Clock: wall time for now(), a resolved timeout for
 * sleep(). The same instance serves the worker's measurements and the
 * throttle's waits. The sleep is the plain JS timer: whether it fires inside a
 * granted background segment is measured, not assumed - the SystemClock
 * decision (pure timer vs injected NativeTimer) follows those measurements.
 */
export class SystemClock implements Clock {
    public now(): number {
        return Date.now();
    }

    public sleep(durationMs: number): Promise<void> {
        if (durationMs <= 0) {
            return Promise.resolve();
        }

        return new Promise<void>((resolve) => setTimeout(resolve, durationMs));
    }
}

Container.register(SystemClock, () => new SystemClock());
