import { AppLogger } from '@/Core/AppLogger';
import { Container } from '@/Core/Container';
import { ModelInstallationFeed } from '@/InferenceModel';
import { EncounterRepository } from '@/Repository/EncounterRepository';
import type { Clock } from '../Clock';
import { WaitReason } from '../ComputeBudget/Data/BudgetAnswer';
import { RecordingStatus } from '../DeviceState/RecordingStatus';
import { SystemClock } from '../SystemClock';
import { ActivityWait } from './ActivityWait';
import { PipelineActivity } from './PipelineActivity';
import { PipelineWorker } from './PipelineWorker';
import { RecordingRecovery } from './RecordingRecovery';
import { StepInvalidator } from './StepInvalidator';
import { StepQueue } from './StepQueue';
import { ActivityPhase } from './PipelineActivitySnapshot';

/**
 * PipelineLifecycle - the single owner of the pipeline's life in the app:
 * start() backfills the queue, invalidates outdated model versions and
 * drains the worker; processNewEncounter() enqueues one new encounter and resumes the loop;
 * stop() stops it cleanly and unsubscribes from the announcement sources.
 * The recorder and the installer announce through their signals (RecordingStatus
 * flips, ModelInstallationFeed), the lifecycle reacts: a recording start stops
 * the drain, a recording stop or a fresh model resumes it - so a failed start
 * or an abandoned session can never freeze the queue. start() and
 * processNewEncounter() never run a second loop: they set the work
 * flag and the running loop re-drains on exit, so every pending encounter is
 * processed exactly once by one loop. start() and processNewEncounter() are fire-and-forget:
 * they launch their work, log the failures and return at once - whoever needs
 * the drained queue awaits whenIdle(). Device strain never stops the drain:
 * the worker holds inside the budget's wait until the phone can run again.
 * The lifecycle publishes no state of its own:
 * one drain-finished event carries the unit count, and whoever needs
 * the queue's waiting count reads the repository itself. A drain that ends in
 * failure schedules one delayed retry with a backoff (2 -> 5 -> 15 min, capped
 * at 30 min): stop() and every announcement cancel it, a successful drain
 * resets the backoff, so a transient error never blocks the queue until the
 * next recording session.
 */
export class PipelineLifecycle {
    public static readonly RETRY_BACKOFF_MS = [120_000, 300_000, 900_000];
    public static readonly RETRY_BACKOFF_CAP_MS = 1_800_000;

    private loopRunning = false;
    private workPending = false;
    private loop: Promise<void> | null = null;
    private readonly drainFinishedListeners = new Set<(nbUnits: number) => void>();
    /** The tail of the launch chain: whenIdle() awaits it to cover the work
     * issued after the call. */
    private pendingWork: Promise<void> = Promise.resolve();
    private nbConsecutiveDrainFailures = 0;
    /** The token of the live retry timer: any increment (a stop, an external
     * wake, a newer failure) invalidates the sleeps still in flight. */
    private retryGeneration = 0;
    private unsubscribeRecordingStarted: (() => void) | null = null;
    private unsubscribeRecordingStopped: (() => void) | null = null;
    private unsubscribeModelInstalled: (() => void) | null = null;

    public constructor(
        private readonly recordingRecovery: RecordingRecovery,
        private readonly queue: StepQueue,
        private readonly invalidator: StepInvalidator,
        private readonly worker: PipelineWorker,
        private readonly recordingStatus: RecordingStatus,
        private readonly modelInstallationFeed: ModelInstallationFeed,
        private readonly encounterRepository: EncounterRepository,
        private readonly logger: AppLogger,
        private readonly clock: Clock,
        // SAFETY: default is a fresh unobserved activity; production resolves
        // the container singleton so the dev overlay sees the retry wait
        private readonly activity: PipelineActivity = new PipelineActivity(),
    ) {}

    /** Fire-and-forget: subscribes to the announcement signals, backfills the
     * queue of every encounter, invalidates the outdated model versions and
     * starts the first drain. Failures log and leave the app usable: the boot
     * never waits on the pipeline, and whoever needs the drained queue awaits
     * whenIdle(). */
    public start(): void {
        this.unsubscribeRecordingStarted = this.recordingStatus.onRecordingStarted(this.stopForRecording);
        this.unsubscribeRecordingStopped = this.recordingStatus.onRecordingStopped(() => this.resumeAndDrain());
        this.unsubscribeModelInstalled = this.modelInstallationFeed.onModelInstalled(() => this.resumeAndDrain());
        this.chainLaunch(this.boot());
    }

    /** Requests the stop and resolves once the loop drained out (the caller
     * releases nothing: the worker releases the steps' resources itself). The
     * cancellation runs twice: a drain failing inside the whenIdle() window
     * re-arms a timer the caller's stop must not leave behind. */
    public async stop(): Promise<void> {
        this.unsubscribeListeners();
        this.cancelScheduledRetry();
        this.worker.requestStop();
        await this.whenIdle();
        this.cancelScheduledRetry();
    }

    /** Fire-and-forget: enqueues one encounter and resumes the loop. Failures
     * log and leave the encounter to the next drain: the item rows are the
     * source of truth. */
    public processNewEncounter(encounterUuid: string): void {
        this.chainLaunch(this.enqueueEncounter(encounterUuid));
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

    private readonly stopForRecording = (): void => {
        this.worker.requestStop();
    };

    /** The one resume path: every announcement (recording stopped, fresh
     * model) funnels here. An announcement is a fresh event: any scheduled
     * retry dies with it and the backoff resets. */
    private resumeAndDrain(): void {
        this.cancelScheduledRetry();
        this.nbConsecutiveDrainFailures = 0;
        this.worker.resume();
        this.requestDrain();
    }

    private unsubscribeListeners(): void {
        this.unsubscribeRecordingStarted?.();
        this.unsubscribeRecordingStopped?.();
        this.unsubscribeModelInstalled?.();
        this.unsubscribeRecordingStarted = null;
        this.unsubscribeRecordingStopped = null;
        this.unsubscribeModelInstalled = null;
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
        this.resumeAndDrain();
    }

    private async drainUntilDone(): Promise<void> {
        let nbUnits = 0;
        try {
            while (this.workPending) {
                this.workPending = false;
                nbUnits += await this.worker.processPending();
            }
            this.nbConsecutiveDrainFailures = 0;
        } catch (error: unknown) {
            this.nbConsecutiveDrainFailures += 1;
            this.logger.error('[PipelineLifecycle] drain failed', { message: PipelineLifecycle.messageOf(error) });
            this.scheduleRetry();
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
        this.resumeAndDrain();
    }

    /** Notified before the drain's promise resolves: a subscriber that
     * awaits whenIdle() always reads an up-to-date count. */
    private notifyDrainFinished(nbUnits: number): void {
        for (const listener of this.drainFinishedListeners) {
            listener(nbUnits);
        }
    }

    /** Arms one delayed retry after a failed drain: the backoff step for the
     * consecutive failures so far, under one generation token that any stop()
     * or external wake invalidates. A later failure never stacks a second
     * timer: the newest schedule supersedes the sleep still in flight. */
    private scheduleRetry(): void {
        this.retryGeneration += 1;
        const generation = this.retryGeneration;
        const delayMs = PipelineLifecycle.retryBackoffMsOf(this.nbConsecutiveDrainFailures);
        this.activity.setPhase(ActivityPhase.Waiting);
        this.activity.setWait(new ActivityWait(WaitReason.DrainFailedRetry, null, this.clock.now(), delayMs));
        void this.awaitRetry(generation, delayMs);
    }

    private async awaitRetry(generation: number, delayMs: number): Promise<void> {
        await this.clock.sleep(delayMs);
        if (generation !== this.retryGeneration) {
            return; // superseded: stop() or an external wake replaced the timer
        }
        this.clearRetryWait();
        this.worker.resume();
        this.requestDrain();
    }

    private cancelScheduledRetry(): void {
        this.retryGeneration += 1;
        this.clearRetryWait();
    }

    private clearRetryWait(): void {
        const wait = this.activity.snapshot$.get().wait;
        if (wait?.reason === WaitReason.DrainFailedRetry) {
            this.activity.setWait(null);
        }
    }

    private static retryBackoffMsOf(nbConsecutiveFailures: number): number {
        if (nbConsecutiveFailures > PipelineLifecycle.RETRY_BACKOFF_MS.length) {
            return PipelineLifecycle.RETRY_BACKOFF_CAP_MS;
        }

        return PipelineLifecycle.RETRY_BACKOFF_MS[nbConsecutiveFailures - 1];
    }

    private static messageOf(error: unknown): string {
        return error instanceof Error ? error.message : String(error);
    }
}

Container.register(
    PipelineLifecycle,
    () =>
        new PipelineLifecycle(
            Container.get(RecordingRecovery),
            Container.get(StepQueue),
            Container.get(StepInvalidator),
            Container.get(PipelineWorker),
            Container.get(RecordingStatus),
            Container.get(ModelInstallationFeed),
            Container.get(EncounterRepository),
            Container.get(AppLogger),
            Container.get(SystemClock),
            Container.get(PipelineActivity),
        ),
);
