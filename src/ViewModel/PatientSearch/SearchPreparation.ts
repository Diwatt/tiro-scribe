import { Container } from '@/Core/Container';
import { EmbeddingIndexPreparer, type PatientIndexPreparation } from '@/Retrieval';

/**
 * SearchPreparation - keeps the embedding index ready for the searched subject:
 * runs one preparation at a time, drops an overtaken one, and releases the
 * model the screen no longer needs.
 */
export class SearchPreparation {
    private attemptNumber = 0;
    private isPrepared = false;
    private isModelUnloaded = false;
    private task: Promise<void> = Promise.resolve();

    public constructor(private readonly indexPreparer: EmbeddingIndexPreparer) {}

    /** Settles when the running preparation ends, failure included. */
    public async awaitReady(): Promise<void> {
        await this.task;
    }

    /** Drops the running preparation: its late answer is ignored. */
    public cancel(): void {
        this.attemptNumber += 1;
        this.isPrepared = false;
        this.isModelUnloaded = false;
        this.task = Promise.resolve();
    }

    /** The embedding model was given back: the next search loads it again. */
    public hasReleasedModel(): boolean {
        return this.isModelUnloaded;
    }

    /** The model is loaded and the subject's chunks are indexed. */
    public isReady(): boolean {
        return this.isPrepared;
    }

    /** Prepares the subject's index; null answers when a later attempt took its place. */
    public async prepare(patientUuid: string): Promise<PatientIndexPreparation | null> {
        this.attemptNumber += 1;
        const attemptNumber = this.attemptNumber;
        this.isPrepared = false;
        this.isModelUnloaded = false;
        const attempt = this.runAttempt(patientUuid, attemptNumber);
        this.task = attempt.then(
            () => undefined,
            () => undefined,
        );

        return attempt;
    }

    public async releaseModel(): Promise<void> {
        this.isPrepared = false;
        this.isModelUnloaded = true;
        await this.indexPreparer.releaseModel();
    }

    private async runAttempt(patientUuid: string, attemptNumber: number): Promise<PatientIndexPreparation | null> {
        try {
            const preparation = await this.indexPreparer.prepare(patientUuid);
            if (attemptNumber !== this.attemptNumber) {
                return null;
            }
            this.isPrepared = preparation.isModelAvailable;

            return preparation;
        } catch (error: unknown) {
            if (attemptNumber !== this.attemptNumber) {
                return null;
            }

            throw error;
        }
    }
}

Container.register(SearchPreparation, () => new SearchPreparation(Container.get(EmbeddingIndexPreparer)));
