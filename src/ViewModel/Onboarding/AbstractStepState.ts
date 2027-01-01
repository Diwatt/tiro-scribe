import { observable } from '@legendapp/state';
import type { AppLogger } from '@/Core/AppLogger';

/**
 * Abstract base class shared by every onboarding step state.
 * It exposes a basic `isBusy`/`error` pair and a utility to wrap
 * asynchronous work so that the busy flag is toggled automatically.
 */
export abstract class AbstractStepState {
    public readonly isBusy$ = observable<boolean>(false);
    public readonly error$ = observable<string | undefined>(undefined);

    protected constructor(protected readonly logger: AppLogger) {
        // nothing to do here other than retain the logger for subclasses
    }

    /** Resets to the idle state; a subclass overriding it calls `super.reset()` first. */
    public reset(): void {
        this.error$.set(undefined);
        this.isBusy$.set(false);
    }

    protected async runAsyncAction(action: () => Promise<void>): Promise<void> {
        this.isBusy$.set(true);
        try {
            await action();
        } finally {
            this.isBusy$.set(false);
        }
    }
}
