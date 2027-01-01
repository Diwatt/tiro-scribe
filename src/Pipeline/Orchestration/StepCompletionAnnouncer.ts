import { Container } from '@/Core/Container';
import { Event } from '@/Core/Event';
import type { StepCompletion } from './Value/StepCompletion';

/**
 * StepCompletionAnnouncer - the one place a finished step announces itself: the
 * worker publishes when a queue item completes, the screens subscribe to reread
 * what just became available. It carries no state beyond its listeners and
 * knows nothing of the screens.
 */
export class StepCompletionAnnouncer {
    private readonly completionEvent = new Event<StepCompletion>();

    public announce(completion: StepCompletion): void {
        this.completionEvent.emit(completion);
    }

    public onStepCompleted(listener: (completion: StepCompletion) => void): () => void {
        return this.completionEvent.subscribe(listener);
    }
}

Container.register(StepCompletionAnnouncer, () => new StepCompletionAnnouncer());
