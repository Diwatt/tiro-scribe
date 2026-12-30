import type { Observable } from '@legendapp/state';
import { observable } from '@legendapp/state';
import { AppRouter } from '@/Core/AppRouter';
import { Container } from '@/Core/Container';
import { Routes } from '@/Navigation';
import { DeviceMonitor } from '@/ViewModel/Device/DeviceMonitor';
import { QueueState } from '@/ViewModel/Queue/QueueState';
import type { QueueContent } from '@/ViewModel/Queue/Value/QueueContent';
import type { QueuedEncounterProgress } from '@/ViewModel/Queue/Value/QueuedEncounterProgress';
import { QueueFormatter } from '@/ViewModel/Queue/QueueFormatter';
import { QueueScreenView } from './Value/QueueScreenView';

/**
 * QueueScreenState - the transcription queue screen: it publishes the wording
 * of the live queue reading and of the device charge, and opens the encounter
 * the therapist taps.
 */
export class QueueScreenState {
    public readonly view$: Observable<QueueScreenView>;
    private readonly stopQueue: () => void;
    private readonly stopCharging: () => void;

    public constructor(
        private readonly appRouter: AppRouter,
        private readonly queueState: QueueState,
        private readonly deviceMonitor: DeviceMonitor,
        private readonly presenter: QueueFormatter,
    ) {
        this.view$ = observable(this.getScreenView());
        this.stopQueue = this.queueState.queue$.onChange(() => this.publish());
        this.stopCharging = this.deviceMonitor.isCharging.onChange(() => this.publish());
    }

    public dispose(): void {
        this.stopQueue();
        this.stopCharging();
    }

    public goBack(): void {
        this.appRouter.back();
    }

    /** A readable encounter opens on its transcript, the others on their analysis follow-up. */
    public openEncounter(encounterUuid: string): void {
        const queued = QueueScreenState.getQueued(this.queueState.queue$.get(), encounterUuid);
        if (queued?.readiness.isReadable === true) {
            this.appRouter.open(Routes.ENCOUNTER, { encounterUuid });

            return;
        }
        this.appRouter.open(Routes.ANALYSIS, { encounterUuid });
    }

    public openCurrent(): void {
        const running = this.queueState.queue$.get().running;
        if (running === null) {
            return;
        }
        this.openEncounter(running.encounter.getUuid());
    }

    private getScreenView(): QueueScreenView {
        const content = this.queueState.queue$.get();
        const isCharging = this.deviceMonitor.isCharging.get();
        const isWaitingForRetry = content.isWaitingForRetry();

        return new QueueScreenView(
            this.presenter.getStatus(content, isCharging),
            content.getNbQueuedEncounters(),
            content.getOverallRatio(),
            content.running === null ? null : this.presenter.getRunningEncounter(content.running, isWaitingForRetry),
            this.presenter.getWaitingEncounters(content.waiting),
        );
    }

    private publish(): void {
        this.view$.set(this.getScreenView());
    }

    private static getQueued(content: QueueContent, encounterUuid: string): QueuedEncounterProgress | null {
        if (content.running?.encounter.getUuid() === encounterUuid) {
            return content.running;
        }

        return content.waiting.find((entry) => entry.encounter.getUuid() === encounterUuid) ?? null;
    }
}

Container.register(
    QueueScreenState,
    () =>
        new QueueScreenState(
            Container.get(AppRouter),
            Container.get(QueueState),
            Container.get(DeviceMonitor),
            Container.get(QueueFormatter),
        ),
);
