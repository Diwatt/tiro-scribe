import type { Observable, ObservableObject } from '@legendapp/state';
import { observable } from '@legendapp/state';
import { AppLogger } from '@/Core/AppLogger';
import { AppRouter } from '@/Core/AppRouter';
import { Container } from '@/Core/Container';
import { ErrorMessage } from '@/Exception';
import { RoutePath } from '@/Navigation';
import { PipelineActivity, PipelineLifecycle } from '@/Pipeline';
import { EncounterRepository } from '@/Repository/EncounterRepository';
import { PatientListState } from '@/ViewModel/Patient/List/PatientListState';
import { PatientStatus } from '@/ViewModel/Patient/Value/PatientStatus';
import type { PatientPreviewView } from '@/ViewModel/Patient/Value/PatientPreviewView';
import { QueueState } from '@/ViewModel/Queue/QueueState';
import type { ScreenLoad } from '@/ViewModel/ScreenLoad/ScreenLoad';
import { ScreenLoadState } from '@/ViewModel/ScreenLoad/ScreenLoadState';
import { AnalysisLoader } from './AnalysisLoader';
import { AnalysisPresenter } from './AnalysisPresenter';
import { PipelineWatchCollection } from './Value/PipelineWatchCollection';
import type { AnalysisView } from './Value/AnalysisView';
import type { LoadedAnalysis } from './Value/LoadedAnalysis';

/**
 * AnalysisState - the analysis follow-up of one encounter: it follows
 * the live queue reading and the pipeline activity, rereads the encounter
 * after each pass and delegates its wording to AnalysisPresenter.
 */
export class AnalysisState {
    public readonly view$: ObservableObject<ScreenLoad<AnalysisView>>;
    public readonly isSelectorOpen$: Observable<boolean> = observable(false);
    public readonly query$: Observable<string> = observable('');

    private readonly loadState = new ScreenLoadState<AnalysisView>();
    private encounterUuid: string | null = null;
    private analyzed: LoadedAnalysis | null = null;
    private stopQueueSubscription: (() => void) | null = null;
    private stopActivitySubscription: (() => void) | null = null;
    private stopProcessingSubscription: (() => void) | null = null;

    public constructor(
        private readonly logger: AppLogger,
        private readonly appRouter: AppRouter,
        private readonly encounterRepository: EncounterRepository,
        private readonly loader: AnalysisLoader,
        private readonly presenter: AnalysisPresenter,
        private readonly pipeline: PipelineWatchCollection,
        private readonly patientListState: PatientListState,
    ) {
        this.view$ = this.loadState.load$;
    }

    public async assignToPatient(targetPatientId: string): Promise<void> {
        const encounterUuid = this.encounterUuid;
        if (encounterUuid === null) {
            return;
        }
        try {
            await this.encounterRepository.reassignPatientAndPruneProvisional(encounterUuid, targetPatientId);
            this.closeSelector();
            await this.refresh();
        } catch (error: unknown) {
            this.logger.error('[AnalysisState] reassignment failed', {
                encounterUuid,
                message: ErrorMessage.describe(error),
            });
        }
    }

    public async assignToSuggestedPatient(): Promise<void> {
        const closestPatientId = this.analyzed?.attachedPatient.confirmation?.closest?.patientId ?? null;
        if (closestPatientId === null) {
            return;
        }
        await this.assignToPatient(closestPatientId);
    }

    public closeSelector(): void {
        this.isSelectorOpen$.set(false);
        this.query$.set('');
    }

    public async confirmAsNewPatient(): Promise<void> {
        const encounterUuid = this.encounterUuid;
        if (encounterUuid === null) {
            return;
        }
        try {
            await this.encounterRepository.confirmProvisionalPatient(encounterUuid);
            await this.refresh();
        } catch (error: unknown) {
            this.logger.error('[AnalysisState] confirmation failed', {
                encounterUuid,
                message: ErrorMessage.describe(error),
            });
        }
    }

    public dispose(): void {
        this.stopListening();
        this.encounterUuid = null;
        this.analyzed = null;
        this.closeSelector();
    }

    public getAssignablePatients(): PatientPreviewView[] {
        const provisionalPatientId = this.analyzed?.attachedPatient.confirmation?.provisionalPatientId ?? null;
        const query = this.query$.get().trim().toLocaleLowerCase();

        return this.patientListState.patients$
            .get()
            .filter(
                (patient) =>
                    patient.id !== provisionalPatientId &&
                    patient.status !== PatientStatus.NewVoice &&
                    (query.length === 0 || patient.name.toLocaleLowerCase().includes(query)),
            );
    }

    public goBack(): void {
        this.appRouter.back();
    }

    public async load(encounterUuid: string): Promise<void> {
        this.dispose();
        this.encounterUuid = encounterUuid;
        this.loadState.showLoading();
        this.listenForUpdates();
        await this.refresh();
    }

    public openIdentification(): void {
        const encounterUuid = this.encounterUuid;
        if (encounterUuid === null) {
            return;
        }
        this.appRouter.open(RoutePath.IDENTIFICATION, { encounterUuid });
    }

    /** The transcript reads as soon as its text and speakers are whole. */
    public openTranscript(): void {
        const encounterUuid = this.encounterUuid;
        if (encounterUuid === null) {
            return;
        }
        this.appRouter.open(RoutePath.ENCOUNTER, { encounterUuid });
    }

    public async openSelector(): Promise<void> {
        if (this.analyzed?.attachedPatient.confirmation == null) {
            return;
        }
        this.isSelectorOpen$.set(true);
        await this.patientListState.load();
    }

    public async retry(): Promise<void> {
        const encounterUuid = this.encounterUuid;
        if (encounterUuid === null) {
            return;
        }
        await this.load(encounterUuid);
    }

    public setQuery(query: string): void {
        this.query$.set(query);
    }

    private listenForUpdates(): void {
        this.stopQueueSubscription = this.pipeline.queue.queue$.onChange(() => this.publish());
        this.stopActivitySubscription = this.pipeline.activity.subscribe(() => this.publish());
        this.stopProcessingSubscription = this.pipeline.lifecycle.onProcessingFinished(() => void this.refresh());
    }

    private publish(): void {
        const analyzed = this.analyzed;
        if (analyzed === null) {
            return;
        }
        this.loadState.showReady(
            this.presenter.getView(analyzed, this.pipeline.queue.queue$.get(), this.pipeline.activity.getReading()),
        );
    }

    private async refresh(): Promise<void> {
        const encounterUuid = this.encounterUuid;
        if (encounterUuid === null) {
            return;
        }
        try {
            this.analyzed = await this.loader.load(encounterUuid);
            this.publish();
        } catch (error: unknown) {
            this.analyzed = null;
            this.publishFailure(encounterUuid, error);
        }
    }

    private publishFailure(encounterUuid: string, error: unknown): void {
        this.logger.error('[AnalysisState] load failed', {
            encounterUuid,
            message: ErrorMessage.describe(error),
        });
        this.loadState.showFailed(this.presenter.getFailureMessage());
    }

    private stopListening(): void {
        this.stopQueueSubscription?.();
        this.stopQueueSubscription = null;
        this.stopActivitySubscription?.();
        this.stopActivitySubscription = null;
        this.stopProcessingSubscription?.();
        this.stopProcessingSubscription = null;
    }
}

Container.register(
    AnalysisState,
    () =>
        new AnalysisState(
            Container.get(AppLogger),
            Container.get(AppRouter),
            Container.get(EncounterRepository),
            Container.get(AnalysisLoader),
            Container.get(AnalysisPresenter),
            new PipelineWatchCollection(
                Container.get(QueueState),
                Container.get(PipelineActivity),
                Container.get(PipelineLifecycle),
            ),
            Container.get(PatientListState),
        ),
);
