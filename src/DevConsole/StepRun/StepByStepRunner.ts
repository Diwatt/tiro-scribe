import { AppLogger } from '@/Core/AppLogger';
import { Container } from '@/Core/Container';
import type { Encounter } from '@/Entity/Encounter';
import type { QueueItem } from '@/Entity/QueueItem';
import { QueueItemStatus } from '@/Entity/Value/QueueItemStatus';
import { StepKey } from '@/Entity/Value/StepKey';
import { PipelineLifecycle, PipelineWorker, type StepGraph } from '@/Pipeline';
import { QueueItemRepository } from '@/Repository/QueueItemRepository';
import { StepRunException } from '../Exception/StepRunException';
import { E2eScenarioState } from '../State/E2eScenarioState';
import { StepSummarizer } from './StepSummarizer';
import { ErrorMessage } from '@/Exception';

/** The result of one isolated step run: what ran and what it produced. */
export class StepRunResult {
    public constructor(
        public readonly stepKey: StepKey,
        public readonly durationMs: number,
        public readonly summary: string,
    ) {}
}

class ParkedItem {
    public constructor(
        public readonly item: QueueItem,
        public readonly status: QueueItemStatus,
    ) {}
}

/**
 * Runs ONE pipeline step of ONE encounter: the lifecycle is stopped and drained, every other
 * processable queue item is parked (Paused is not processable, so the worker cannot chain into
 * the next step), and the parked statuses are restored in a finally whatever happens. The
 * lifecycle stays stopped until resumePipeline() is called.
 */
export class StepByStepRunner {
    private isStepRunning = false;

    public constructor(
        private readonly lifecycle: PipelineLifecycle,
        private readonly worker: PipelineWorker,
        private readonly queueItemRepository: QueueItemRepository,
        private readonly e2eScenarioState: E2eScenarioState,
        private readonly summarizer: StepSummarizer,
        private readonly logger: AppLogger,
    ) {}

    /** The real pipeline steps, in graph order. */
    public static getStepKeys(graph: StepGraph): readonly StepKey[] {
        return graph.getSteps().map((step) => step.key);
    }

    /** @throws {StepRunException} When a scenario runs, another manual step is already in flight, or the step item is absent, running or completed. */
    public async runStep(encounter: Encounter, stepKey: StepKey): Promise<StepRunResult> {
        // Synchronous mutex, before any await: queued taps during a saturated
        // ASR decode must never start a second concurrent worker pass (the
        // shared throttle phase machine corrupts under parallel passes).
        if (this.isStepRunning) {
            throw new StepRunException('A step is already running: wait for it to finish', 'STEP_RUN_IN_PROGRESS');
        }
        if (this.e2eScenarioState.isRunning()) {
            throw new StepRunException(
                'A scenario is running: stop it before stepping the pipeline',
                'E2E_ALREADY_RUNNING',
            );
        }
        this.isStepRunning = true;
        try {
            await this.lifecycle.stop();
            const parked = await this.parkOtherItems(encounter.getUuid(), stepKey);
            try {
                const startedAtMs = Date.now();
                // stop() asked the worker to stop (one-way flag): lift it or
                // processPending returns Stopped without running any job. The
                // loop stays paused, so nothing chains past this single pass.
                this.worker.resume();
                await this.worker.processPending();
                const durationMs = Date.now() - startedAtMs;
                const summary = await this.summarizer.summarize(encounter, stepKey);

                return new StepRunResult(stepKey, durationMs, summary);
            } finally {
                await this.restoreParkedItems(parked);
            }
        } finally {
            this.isStepRunning = false;
        }
    }

    /** Hands the pipeline back to its normal event-driven life. */
    public resumePipeline(): void {
        this.lifecycle.start();
    }

    private async parkOtherItems(encounterId: string, stepKey: StepKey): Promise<ParkedItem[]> {
        const target = await this.queueItemRepository.findByEncounterAndStep(encounterId, stepKey);
        if (target === null) {
            throw new StepRunException(`No queue item for step ${stepKey}`, 'STEP_NOT_QUEUED');
        }
        if (target.getStatus() === QueueItemStatus.Completed) {
            throw new StepRunException(`Step ${stepKey} is already completed`, 'STEP_ALREADY_COMPLETED');
        }
        if (target.getStatus() === QueueItemStatus.Running) {
            throw new StepRunException(`Step ${stepKey} is already running`, 'STEP_ALREADY_RUNNING');
        }
        const parked: ParkedItem[] = [];
        for (const item of await this.queueItemRepository.listAll()) {
            if (item.getUuid() === target.getUuid() || !item.isProcessable) {
                continue;
            }
            parked.push(new ParkedItem(item, item.getStatus()));
            item.setStatus(QueueItemStatus.Paused);
            await this.queueItemRepository.persist(item);
        }
        if (target.getStatus() === QueueItemStatus.Paused) {
            target.setStatus(QueueItemStatus.Pending);
            await this.queueItemRepository.persist(target);
        }

        return parked;
    }

    private async restoreParkedItems(parked: readonly ParkedItem[]): Promise<void> {
        for (const entry of parked) {
            try {
                entry.item.setStatus(entry.status);
                await this.queueItemRepository.persist(entry.item);
            } catch (error) {
                this.logger.warn('[StepByStepRunner] failed to restore a parked queue item', {
                    queueItemUuid: entry.item.getUuid(),
                    message: ErrorMessage.describe(error),
                });
            }
        }
    }
}

Container.register(
    StepByStepRunner,
    () =>
        new StepByStepRunner(
            Container.get(PipelineLifecycle),
            Container.get(PipelineWorker),
            Container.get(QueueItemRepository),
            Container.get(E2eScenarioState),
            Container.get(StepSummarizer),
            Container.get(AppLogger),
        ),
);
