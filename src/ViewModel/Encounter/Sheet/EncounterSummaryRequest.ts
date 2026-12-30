import { Container } from '@/Core/Container';
import { QueueItem } from '@/Entity/QueueItem';
import { CursorUnit } from '@/Entity/Value/CursorUnit';
import { ExecutionMode } from '@/Entity/Value/ExecutionMode';
import { QueueItemStatus } from '@/Entity/Value/QueueItemStatus';
import { StepKey } from '@/Entity/Value/StepKey';
import { EncounterNotFoundException } from '@/Exception';
import { PipelineLifecycle } from '@/Pipeline';
import { EncounterRepository } from '@/Repository/EncounterRepository';
import { QueueItemRepository } from '@/Repository/QueueItemRepository';

/** EncounterSummaryRequest - the on-demand summary: the missing item is created
 * with the Now pace, a stuck one (failed retries, stale mode) goes back to
 * pending with the Now pace, then the loop wakes. Completed summaries are never
 * touched. */
export class EncounterSummaryRequest {
    public constructor(
        private readonly encounterRepository: EncounterRepository,
        private readonly queueItemRepository: QueueItemRepository,
        private readonly pipelineLifecycle: PipelineLifecycle,
    ) {}

    public async request(uuid: string): Promise<void> {
        const item = await this.getSummaryItem(uuid);
        if (item !== null) {
            await this.queueItemRepository.persist(item);
        }
        this.pipelineLifecycle.requestProcessing();
    }

    private async getSummaryItem(uuid: string): Promise<QueueItem | null> {
        const existing = await this.queueItemRepository.findByEncounterAndStep(uuid, StepKey.EncounterSummary);
        if (existing === null) {
            const encounter = await this.encounterRepository.findOne({ uuid });
            if (encounter === null) {
                throw new EncounterNotFoundException(uuid);
            }

            return QueueItem.createForStep(
                uuid,
                encounter.getEncryptedAudioPaths()[0] ?? '',
                StepKey.EncounterSummary,
                CursorUnit.BlockIndex,
                ExecutionMode.Now,
            );
        }
        if (existing.getStatus() === QueueItemStatus.Completed) {
            return null;
        }
        existing.setExecutionMode(ExecutionMode.Now);
        existing.setStatus(QueueItemStatus.Pending);
        existing.setNbRetries(0);
        existing.setErrorMessage('');

        return existing;
    }
}

Container.register(
    EncounterSummaryRequest,
    () =>
        new EncounterSummaryRequest(
            Container.get(EncounterRepository),
            Container.get(QueueItemRepository),
            Container.get(PipelineLifecycle),
        ),
);
