import type { Observable } from '@legendapp/state';
import { observable } from '@legendapp/state';
import { AppRouter } from '@/Core/AppRouter';
import { Container } from '@/Core/Container';
import { RoutePath } from '@/Navigation';
import { DeviceMonitor } from '@/ViewModel/Device/DeviceMonitor';
import { QueueScreenPresenter } from '@/ViewModel/Queue/QueueScreenPresenter';
import { QueueState } from '@/ViewModel/Queue/QueueState';
import type { QueueContent } from '@/ViewModel/Queue/Value/QueueContent';
import type { QueuedEncounterProgress } from '@/ViewModel/Queue/Value/QueuedEncounterProgress';
import type { QueueScreenView } from './Value/QueueScreenView';

/**
 * QueueScreenState - the transcription queue screen: it publishes the view its
 * presenter builds from the live queue and the device charge, and opens the
 * encounter the therapist taps.
 */
export class QueueScreenState {
    public readonly view$: Observable<QueueScreenView>;

    public constructor(
        private readonly appRouter: AppRouter,
        private readonly queueState: QueueState,
        private readonly deviceMonitor: DeviceMonitor,
        private readonly presenter: QueueScreenPresenter,
    ) {
        this.view$ = observable(this.getScreenView());
        this.queueState.queue$.onChange(() => this.publish());
        this.deviceMonitor.isCharging$.onChange(() => this.publish());
    }

    public goBack(): void {
        this.appRouter.back();
    }

    /** A readable encounter opens on its transcript, the others on their analysis follow-up. */
    public openEncounter(encounterUuid: string): void {
        const queued = QueueScreenState.getQueued(this.queueState.queue$.get(), encounterUuid);
        if (queued?.readiness.isReadable === true) {
            this.appRouter.open(RoutePath.ENCOUNTER, { encounterUuid });

            return;
        }
        this.appRouter.open(RoutePath.ANALYSIS, { encounterUuid });
    }

    public openCurrent(): void {
        const running = this.queueState.queue$.get().running;
        if (running === null) {
            return;
        }
        this.openEncounter(running.encounter.getUuid());
    }

    private getScreenView(): QueueScreenView {
        return this.presenter.getView(this.queueState.queue$.get(), this.deviceMonitor.isCharging$.get());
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
            Container.get(QueueScreenPresenter),
        ),
);
