import { AppLogger } from '@/Core/AppLogger';
import { Container } from '@/Core/Container';
import { ModelInstallationFeed } from '@/InferenceModel';
import { EncounterRepository } from '@/Repository/EncounterRepository';
import { PipelineWorker } from './PipelineWorker';
import { RecordingRecovery } from './RecordingRecovery';
import { StepInvalidator } from './StepInvalidator';
import { StepQueue } from './StepQueue';

/**
 * PipelineLifecycle - the single owner of the pipeline's life in the app:
 * start() backfills the queue, invalidates outdated model versions and
 * drains the worker; processNewEncounter() enqueues one new encounter and resumes the loop;
 * pauseForRecording() stops the drain while a recording runs; stop() stops
 * it cleanly. start() and processNewEncounter() never run a second loop: they set the work
 * flag and the running loop re-drains on exit, so every pending encounter is
 * processed exactly once by one loop. start() and processNewEncounter() are fire-and-forget:
 * they launch their work, log the failures and return at once - whoever needs
 * the drained queue awaits whenIdle(). Device strain never stops the drain:
 * the worker holds inside the budget's wait until the phone can run again,
 * and a refusal (a running recording) waits for the wake the recorder sends
 * at the end of the session. The lifecycle publishes no state of its own:
 * one drain-finished event carries the unit count, and whoever needs the
 * queue's waiting count reads the repository itself.
 */
export class PipelineLifecycle {
    private loopRunning = false;
    private workPending = false;
    private loop: Promise<void> | null = null;
    private readonly drainFinishedListeners = new Set<(nbUnits: number) => void>();
    /** The tail of the launch chain: whenIdle() awaits it to cover the work
     * issued after the call. */
    private pendingWork: Promise<void> = Promise.resolve();

    public constructor(
        private readonly recordingRecovery: RecordingRecovery,
        private readonly queue: StepQueue,
        private readonly invalidator: StepInvalidator,
        private readonly worker: PipelineWorker,
        private readonly encounterRepository: EncounterRepository,
        private readonly logger: AppLogger,
    ) {}

    /** Fire-and-forget: backfills the queue of every encounter, invalidates
     * the outdated model versions and starts the first drain. Failures log
     * and leave the app usable: the boot never waits on the pipeline, and
     * whoever needs the drained queue awaits whenIdle(). */
    public start(): void {
        this.chainLaunch(this.boot());
    }

    /** The drain stops while a recording runs: the recording keeps the phone
     * for itself, and the next wake resumes from the cursors. */
    public pauseForRecording(): void {
        this.worker.requestStop();
    }

    /** Fire-and-forget: enqueues one encounter and resumes the loop. Failures
     * log and leave the encounter to the next drain: the item rows are the
     * source of truth. */
    public processNewEncounter(encounterUuid: string): void {
        this.chainLaunch(this.enqueueEncounter(encounterUuid));
    }

    /** Requests the stop and resolves once the loop drained out (the caller
     * releases nothing: the worker releases the steps' resources itself). */
    public async stop(): Promise<void> {
        this.worker.requestStop();
        await this.whenIdle();
    }

    /** Resumes the stopped worker and drains once: the wake the model
     * installer sends when a fresh model unblocks a drain that waited for it. */
    public wake(): void {
        this.worker.resume();
        this.requestDrain();
    }

    /** Resolves when everything issued so far finished: the pending boots and
     * enqueues (they never reject, they log their failures) and the drain
     * they started. */
    public async whenIdle(): Promise<void> {
        await this.pendingWork;
        if (this.loop != null) {
            await this.loop;
        }
    }

    /** Subscribes to the drain-finished event: the listener receives the
     * number of units the drain ran; the returned function unsubscribes. */
    public onDrainFinished(listener: (nbUnits: number) => void): () => void {
        this.drainFinishedListeners.add(listener);

        return () => {
            this.drainFinishedListeners.delete(listener);
        };
    }

    private requestDrain(): void {
        this.workPending = true;
        if (this.loopRunning) {
            return; // the running loop re-drains on exit
        }
        this.loopRunning = true;
        this.loop = this.drainUntilDone();
    }

    /** Appends a launch to the awaited work: whenIdle() resolves only once
     * every launch issued so far finished. */
    private chainLaunch(launch: Promise<void>): void {
        this.pendingWork = this.pendingWork.then(() => launch);
    }

    private async boot(): Promise<void> {
        try {
            // A crash leaves the encounter Recording with a stale duration:
            // the file's real audio duration becomes the encounter's before
            // the queue backfill picks the encounter up.
            await this.recordingRecovery.recoverInterruptedRecordings();
            await this.queue.ensureQueueForEveryEncounter();
            await this.invalidator.invalidateOutdatedSteps();
        } catch (error: unknown) {
            this.logger.error('[PipelineLifecycle] start failed', { message: PipelineLifecycle.messageOf(error) });

            return;
        }
        this.wake();
    }

    private async drainUntilDone(): Promise<void> {
        let nbUnits = 0;
        try {
            while (this.workPending) {
                this.workPending = false;
                nbUnits += await this.worker.processPending();
            }
        } catch (error: unknown) {
            this.logger.error('[PipelineLifecycle] drain failed', { message: PipelineLifecycle.messageOf(error) });
        } finally {
            this.loopRunning = false;
            this.loop = null;
        }
        this.notifyDrainFinished(nbUnits);
    }

    private async enqueueEncounter(encounterUuid: string): Promise<void> {
        try {
            const encounter = await this.encounterRepository.findOne({ uuid: encounterUuid });
            if (encounter == null) {
                this.logger.warn('[PipelineLifecycle] wake found no encounter', { encounterUuid });

                return;
            }
            await this.queue.ensureQueueForEncounter(encounter);
        } catch (error: unknown) {
            this.logger.error('[PipelineLifecycle] wake failed', {
                encounterUuid,
                message: PipelineLifecycle.messageOf(error),
            });

            return;
        }
        this.wake();
    }

    /** Notified before the drain's promise resolves: a subscriber that
     * awaits whenIdle() always reads an up-to-date count. */
    private notifyDrainFinished(nbUnits: number): void {
        for (const listener of this.drainFinishedListeners) {
            listener(nbUnits);
        }
    }

    private static messageOf(error: unknown): string {
        return error instanceof Error ? error.message : String(error);
    }
}

Container.register(
    PipelineLifecycle,
    () => {
        // the wake resolves the lifecycle lazily: a rebuilt singleton (a swapped
        // device-state reader) stays the target of the install notification
        Container.get(ModelInstallationFeed).onModelInstalled(() => Container.get(PipelineLifecycle).wake());

        return new PipelineLifecycle(
            Container.get(RecordingRecovery),
            Container.get(StepQueue),
            Container.get(StepInvalidator),
            Container.get(PipelineWorker),
            Container.get(EncounterRepository),
            Container.get(AppLogger),
        );
    },
);
