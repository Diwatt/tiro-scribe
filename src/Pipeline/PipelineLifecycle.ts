import { observable } from '@legendapp/state';
import { AppLogger } from '@/Core/AppLogger';
import { Container } from '@/Core/Container';
import { EncounterRepository } from '@/Repository/EncounterRepository';
import { QueueItemRepository } from '@/Repository/QueueItemRepository';
import type { Clock } from './Clock';
import { RefusedReason } from './ComputeBudget/Data/BudgetAnswer';
import type { DeviceStateReader } from './DeviceState/DeviceStateReader';
import { SystemDeviceStateReader } from './DeviceState/SystemDeviceStateReader';
import { PipelineWorker } from './PipelineWorker';
import { StepInvalidator } from './StepInvalidator';
import { StepQueue } from './StepQueue';
import { SystemClock } from './SystemClock';

/**
 * PipelineLifecycle - the single owner of the pipeline's life in the app:
 * start() backfills the queue, invalidates outdated model versions and
 * drains the worker; wake() enqueues one new encounter and resumes the loop;
 * pauseForRecording() stops the drain while a recording runs; stop() stops
 * it cleanly. start() and wake() never run a second loop: they set the work
 * flag and the running loop re-drains on exit, so every pending encounter is
 * processed exactly once by one loop. A drain that a budget refusal stopped
 * rearms on its own: the charger for the battery causes, a constant delay
 * otherwise - a stop() or a recording cancels the rearm.
 */
export class PipelineLifecycle {
    /** [TO BE CALIBRATED ON DEVICE] the delay that rearms a drain after a
     * refusal no device event can lift (thermal, power saver, a model the
     * catalogue still misses). */
    public static readonly REARM_DELAY_MS = 60_000;

    /** The encounters whose queue still holds work: the home screen reads it. */
    public readonly nbWaiting$ = observable(0);
    /** Whether a drain is running: the home screen reads it. */
    public readonly processing$ = observable(false);

    private loopRunning = false;
    private workPending = false;
    private loop: Promise<void> | null = null;
    private nbUnitsOfLastDrain = 0;
    private isStopRequested = false;

    public constructor(
        private readonly queue: StepQueue,
        private readonly invalidator: StepInvalidator,
        private readonly worker: PipelineWorker,
        private readonly encounterRepository: EncounterRepository,
        private readonly queueItemRepository: QueueItemRepository,
        private readonly clock: Clock,
        private readonly deviceStateReader: DeviceStateReader,
        private readonly logger: AppLogger,
    ) {}

    /** Backfills the queue of every encounter, invalidates the outdated
     * model versions and starts the first drain. The failures log and leave
     * the app usable: the boot never waits on the pipeline. */
    public async start(): Promise<void> {
        try {
            await this.queue.ensureQueueForEveryEncounter();
            await this.invalidator.invalidateOutdatedSteps();
            await this.refreshWaiting();
        } catch (error: unknown) {
            this.logger.error('[PipelineLifecycle] start failed', { message: PipelineLifecycle.messageOf(error) });

            return;
        }
        this.isStopRequested = false;
        this.worker.resume();
        this.requestDrain();
    }

    /** The drain stops while a recording runs: the recording keeps the phone
     * for itself, and the next wake resumes from the cursors. */
    public pauseForRecording(): void {
        this.isStopRequested = true;
        this.worker.requestStop();
    }

    /** Enqueues one encounter and resumes the loop. The enqueuing failures
     * log and leave the encounter to the next drain: the item rows are the
     * source of truth. */
    public async wake(encounterUuid: string): Promise<void> {
        try {
            const encounter = await this.encounterRepository.findOne({ uuid: encounterUuid });
            if (encounter == null) {
                this.logger.warn('[PipelineLifecycle] wake found no encounter', { encounterUuid });

                return;
            }
            await this.queue.ensureQueueForEncounter(encounter);
            await this.refreshWaiting();
        } catch (error: unknown) {
            this.logger.error('[PipelineLifecycle] wake failed', {
                encounterUuid,
                message: PipelineLifecycle.messageOf(error),
            });

            return;
        }
        this.isStopRequested = false;
        this.worker.resume();
        this.requestDrain();
    }

    /** Requests the stop and resolves once the loop drained out (the caller
     * releases nothing: the worker releases the steps' resources itself). A
     * rearmed drain cancels: an explicit stop waits for the user. */
    public async stop(): Promise<void> {
        this.isStopRequested = true;
        this.worker.requestStop();
        await this.whenIdle();
    }

    /** Resolves when no drain is running. */
    public async whenIdle(): Promise<void> {
        if (this.loop != null) {
            await this.loop;
        }
    }

    /** The units the last completed drain ran: the dev runner reads it. */
    public getNbUnitsOfLastDrain(): number {
        return this.nbUnitsOfLastDrain;
    }

    private requestDrain(): void {
        this.workPending = true;
        if (this.loopRunning) {
            return; // the running loop re-drains on exit
        }
        this.loopRunning = true;
        this.loop = this.drainUntilDone();
    }

    private async drainUntilDone(): Promise<void> {
        this.processing$.set(true);
        this.nbUnitsOfLastDrain = 0;
        let refusalCause: RefusedReason | null = null;
        try {
            while (this.workPending) {
                this.workPending = false;
                this.nbUnitsOfLastDrain += await this.worker.processPending();
                await this.refreshWaiting();
                const cause = this.worker.getLastRefusalCause();
                if (cause != null && !this.isStopRequested) {
                    refusalCause = cause;
                    break;
                }
            }
        } catch (error: unknown) {
            this.logger.error('[PipelineLifecycle] drain failed', { message: PipelineLifecycle.messageOf(error) });
        } finally {
            this.loopRunning = false;
            this.loop = null;
            this.processing$.set(false);
            await this.refreshWaiting();
        }
        if (refusalCause != null) {
            await this.waitForRearmConditionOf(refusalCause);
            if (!this.isStopRequested) {
                this.requestDrain();
            }
        }
    }

    /** The refusal's cause may lift by itself: the charger for the battery
     * causes, a constant delay for every other one (thermal, power saver, a
     * missing model). */
    private async waitForRearmConditionOf(cause: RefusedReason): Promise<void> {
        if (PipelineLifecycle.isChargingCauseOf(cause)) {
            await this.deviceStateReader.whenCharging();

            return;
        }
        await this.clock.sleep(PipelineLifecycle.REARM_DELAY_MS);
    }

    private static isChargingCauseOf(cause: RefusedReason): boolean {
        return cause === RefusedReason.BatteryLow || cause === RefusedReason.BatteryReservedForRecording;
    }

    private async refreshWaiting(): Promise<void> {
        this.nbWaiting$.set(await this.queueItemRepository.countEncountersWithUnfinishedWork());
    }

    private static messageOf(error: unknown): string {
        return error instanceof Error ? error.message : String(error);
    }
}

Container.register(
    PipelineLifecycle,
    () =>
        new PipelineLifecycle(
            Container.get(StepQueue),
            Container.get(StepInvalidator),
            Container.get(PipelineWorker),
            Container.get(EncounterRepository),
            Container.get(QueueItemRepository),
            Container.get(SystemClock),
            Container.get(SystemDeviceStateReader),
            Container.get(AppLogger),
        ),
);
