import { Container } from '@/Core/Container';

/**
 * SearchQueue - runs the patient searches one after another, the native
 * embedder refusing overlapping calls; an overtaken run is dropped before it
 * starts, and the run it hands over publishes its own failures.
 */
export class SearchQueue {
    private attemptNumber = 0;
    private task: Promise<void> = Promise.resolve();

    public cancel(): void {
        this.attemptNumber += 1;
    }

    public isCurrent(attemptNumber: number): boolean {
        return attemptNumber === this.attemptNumber;
    }

    /** Runs after the previous run has settled, unless a newer run took its place. */
    public async run(search: (attemptNumber: number) => Promise<void>): Promise<void> {
        this.attemptNumber += 1;
        const attemptNumber = this.attemptNumber;
        const previousTask = this.task;
        this.task = (async () => {
            await previousTask;
            if (this.isCurrent(attemptNumber)) {
                await search(attemptNumber);
            }
        })();
        await this.task;
    }
}

Container.register(SearchQueue, () => new SearchQueue());
