import { Container } from '@/Core/Container';
import { QueueFormatter } from './QueueFormatter';
import type { QueueContent } from './Value/QueueContent';
import { QueueScreenView } from './Value/QueueScreenView';

/** QueueScreenPresenter - the queue screen's view: the waiting encounters and why they
 * wait, from the live queue content and the charge state. */
export class QueueScreenPresenter {
    public constructor(private readonly queueFormatter: QueueFormatter) {}

    public getView(queueContent: QueueContent, isCharging: boolean): QueueScreenView {
        return new QueueScreenView(
            this.queueFormatter.getWaitingStatus(queueContent, isCharging),
            this.queueFormatter.getWaitingEncounters(queueContent.waiting),
        );
    }
}

Container.register(QueueScreenPresenter, () => new QueueScreenPresenter(Container.get(QueueFormatter)));
