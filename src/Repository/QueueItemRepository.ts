import { Container } from '@/Core/Container';
import { Database } from '@/Database/Database';
import { QueueItem } from '@/Entity/QueueItem';
import { QueueItemStatus } from '@/Entity/Value/QueueItemStatus';
import type { StepKey } from '@/Entity/Value/StepKey';
import { AbstractRepository } from './AbstractRepository';

export class QueueItemRepository extends AbstractRepository<QueueItem> {
    public async findByEncounterAndStep(encounterId: string, step: StepKey): Promise<QueueItem | null> {
        return this.findOne({ encounterId, step });
    }

    /** True when every queued step the item depends on is Completed: a step
     * never completes while an upstream step still has work. */
    public async isEveryDependencyCompleted(encounterId: string, stepKeys: readonly StepKey[]): Promise<boolean> {
        for (const stepKey of stepKeys) {
            const item = await this.findByEncounterAndStep(encounterId, stepKey);
            if (item?.getStatus() !== QueueItemStatus.Completed) {
                return false;
            }
        }

        return true;
    }

    /** How many queue items still await processing: the processable ones plus
     * the job currently reserved. A Running item is invisible to
     * findProcessable yet must keep the background grant alive while it runs. */
    public async countUnfinishedItems(): Promise<number> {
        const [processable, running] = await Promise.all([
            this.findProcessable(),
            this.find({ status: QueueItemStatus.Running }),
        ]);

        return processable.length + running.length;
    }

    /** Every queue item of one encounter, any status: the UI derives the
     * encounter's processing state from them. */
    public async findByEncounter(encounterId: string): Promise<QueueItem[]> {
        return this.find({ encounterId });
    }

    /** Every queue item of a batch of encounters, any status, in one read. */
    public async findByEncounters(encounterIds: readonly string[]): Promise<QueueItem[]> {
        const wantedIds = new Set(encounterIds);

        return (await this.find({})).filter((item) => wantedIds.has(item.getEncounterId()));
    }

    /** The encounters whose queue still holds work (pending, running or
     * failed): the home screen derives the waiting count from it. Three plain
     * status queries merged in code, like findProcessable. */
    public async countEncountersWithUnfinishedWork(): Promise<number> {
        const [pending, running, failed] = await Promise.all([
            this.find({ status: QueueItemStatus.Pending }),
            this.find({ status: QueueItemStatus.Running }),
            this.find({ status: QueueItemStatus.Failed }),
        ]);
        const encounterIds = new Set<string>(
            [...pending, ...running, ...failed].map((item) => item.getEncounterId()),
        );

        return encounterIds.size;
    }

    /** The encounters whose queue still holds work, in the order their
     * oldest unfinished item was queued: the transcription queue lists them. */
    public async findEncounterIdsWithUnfinishedWork(): Promise<string[]> {
        const [pending, running, failed] = await Promise.all([
            this.find({ status: QueueItemStatus.Pending }),
            this.find({ status: QueueItemStatus.Running }),
            this.find({ status: QueueItemStatus.Failed }),
        ]);
        const ordered = [...pending, ...running, ...failed].sort(
            (first, second) => first.getCreatedAt().valueOf() - second.getCreatedAt().valueOf(),
        );

        return [...new Set<string>(ordered.map((item) => item.getEncounterId()))];
    }

    /** Every queue item, any status: the startup walks read the stamps. */
    public async listAll(): Promise<QueueItem[]> {
        return this.find({});
    }

    /** Pending items and failed items still under their retry limit, in
     * scheduling order (priority first, then creation order). Two plain status
     * queries merged in code: the ORM's `$`-prefixed operators would trip the
     * naming convention lint, and the table is small. */
    public async findProcessable(): Promise<QueueItem[]> {
        const [pending, failed] = await Promise.all([
            this.find({ status: QueueItemStatus.Pending }),
            this.find({ status: QueueItemStatus.Failed }),
        ]);

        return [...pending, ...failed]
            .filter((item) => item.isProcessable)
            .sort(
                (first, second) =>
                    second.getPriority() - first.getPriority() ||
                    first.getCreatedAt().valueOf() - second.getCreatedAt().valueOf(),
            );
    }

    /** Reservations left Running by a killed process go back to Pending without
     * consuming a retry: the work was never proven done or failed. */
    public async resetOrphanReservations(): Promise<number> {
        const orphans = await this.find({ status: QueueItemStatus.Running });
        for (const item of orphans) {
            item.setStatus(QueueItemStatus.Pending);
        }
        await this.persistMany(orphans);

        return orphans.length;
    }
}

Container.register(QueueItemRepository, () => Database.getEntityManager().getRepository(QueueItem));
