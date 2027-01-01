import { Container } from '@/Core/Container';
import type { Clock } from './Clock';

/**
 * SystemClock - the real Clock: wall time for now(), a resolved timeout for
 * sleep(). One instance serves the worker's measurements and the throttle's
 * waits; the plain JS timer's behaviour inside a granted background segment is
 * measured, not assumed, and decides between it and an injected NativeTimer.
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
