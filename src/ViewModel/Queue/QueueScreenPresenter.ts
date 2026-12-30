import { Container } from '@/Core/Container';
import { QueueFormatter } from './QueueFormatter';
import type { QueueContent } from './Value/QueueContent';
import { QueueScreenView } from './Value/QueueScreenView';

/** QueueScreenPresenter - the queue screen's view: the status banner, the running
 * card, the waiting list and the counts, from the live queue content and the charge state. */
export class QueueScreenPresenter {
    public constructor(private readonly queueFormatter: QueueFormatter) {}

    public getView(queueContent: QueueContent, isCharging: boolean): QueueScreenView {
        const isWaitingForRetry = queueContent.isWaitingForRetry();

        return new QueueScreenView(
            this.queueFormatter.getStatus(queueContent, isCharging),
            queueContent.getNbQueuedEncounters(),
            queueContent.getOverallRatio(),
            queueContent.running === null
                ? null
                : this.queueFormatter.getRunningEncounter(queueContent.running, isWaitingForRetry),
            this.queueFormatter.getWaitingEncounters(queueContent.waiting),
        );
    }
}

Container.register(QueueScreenPresenter, () => new QueueScreenPresenter(Container.get(QueueFormatter)));
