import type { Observable, ObservableObject } from '@legendapp/state';
import { observable } from '@legendapp/state';
import { AppLogger } from '@/Core/AppLogger';
import { AppRouter } from '@/Core/AppRouter';
import { Container } from '@/Core/Container';
import { ErrorMessage } from '@/Exception';
import { Routes } from '@/Navigation';
import { PipelineActivity, PipelineLifecycle } from '@/Pipeline';
import { EncounterRepository } from '@/Repository/EncounterRepository';
import { PatientListState } from '@/ViewModel/Patient/List/PatientListState';
import { PatientStatus } from '@/ViewModel/Patient/Value/PatientStatus';
import type { PatientSummary } from '@/ViewModel/Patient/Value/PatientSummary';
import { QueueState } from '@/ViewModel/Queue/QueueState';
import type { ScreenLoad } from '@/ViewModel/ScreenLoad/ScreenLoad';
import { ScreenLoadState } from '@/ViewModel/ScreenLoad/ScreenLoadState';
import { EncounterAnalysisLoader } from './EncounterAnalysisLoader';
import { EncounterAnalysisPresenter } from './EncounterAnalysisPresenter';
import type { EncounterAnalysisView } from './Value/EncounterAnalysisView';
import type { LoadedEncounterAnalysis } from './Value/LoadedEncounterAnalysis';

/**
 * EncounterAnalysisState - the analysis follow-up of one encounter: it follows
 * the live queue reading and the pipeline activity, rereads the encounter
 * after each pass and delegates its wording to EncounterAnalysisPresenter.
 */
export class EncounterAnalysisState {
    public readonly view$: ObservableObject<ScreenLoad<EncounterAnalysisView>>;
    public readonly isSelectorOpen$: Observable<boolean> = observable(false);
    public readonly query$: Observable<string> = observable('');

    private readonly loadState = new ScreenLoadState<EncounterAnalysisView>();
    private encounterUuid: string | null = null;
    private analyzed: LoadedEncounterAnalysis | null = null;
    private stopQueueSubscription: (() => void) | null = null;
    private stopActivitySubscription: (() => void) | null = null;
    private stopProcessingSubscription: (() => void) | null = null;

    public constructor(
        private readonly logger: AppLogger,
        private readonly appRouter: AppRouter,
        private readonly encounterRepository: EncounterRepository,
        private readonly loader: EncounterAnalysisLoader,
        private readonly presenter: EncounterAnalysisPresenter,
        private readonly queueState: QueueState,
        private readonly pipelineActivity: PipelineActivity,
        private readonly pipelineLifecycle: PipelineLifecycle,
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
            this.logger.error('[EncounterAnalysisState] reassignment failed', {
                encounterUuid,
                message: ErrorMessage.describe(error),
            });
        }
    }

    public async assignToSuggestedPatient(): Promise<void> {
        const closestPatientId = this.analyzed?.subjectConfirmation?.closest?.patientId ?? null;
        if (closestPatientId === null) {
            return;
        }
        await this.assignToPatient(closestPatientId);
    }

    public closeSelector(): void {
        this.isSelectorOpen$.set(false);
        this.query$.set('');
    }

    public async confirmAsNewSubject(): Promise<void> {
        const encounterUuid = this.encounterUuid;
        if (encounterUuid === null) {
            return;
        }
        try {
            await this.encounterRepository.confirmProvisionalPatient(encounterUuid);
            await this.refresh();
        } catch (error: unknown) {
            this.logger.error('[EncounterAnalysisState] confirmation failed', {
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

    public getAssignablePatients(): PatientSummary[] {
        const provisionalPatientId = this.analyzed?.subjectConfirmation?.provisionalPatientId ?? null;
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
        this.appRouter.open(Routes.IDENTIFICATION, { encounterUuid });
    }

    /** The transcript reads as soon as its text and speakers are whole. */
    public openTranscript(): void {
        const encounterUuid = this.encounterUuid;
        if (encounterUuid === null) {
            return;
        }
        this.appRouter.open(Routes.ENCOUNTER, { encounterUuid });
    }

    public async openSelector(): Promise<void> {
        if (this.analyzed?.subjectConfirmation == null) {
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
        this.stopQueueSubscription = this.queueState.queue$.onChange(() => this.publish());
        this.stopActivitySubscription = this.pipelineActivity.subscribe(() => this.publish());
        this.stopProcessingSubscription = this.pipelineLifecycle.onProcessingFinished(() => void this.refresh());
    }

    private publish(): void {
        const analyzed = this.analyzed;
        if (analyzed === null) {
            return;
        }
        this.loadState.showReady(
            this.presenter.getView(analyzed, this.queueState.queue$.get(), this.pipelineActivity.getReading()),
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
        this.logger.error('[EncounterAnalysisState] load failed', {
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
    EncounterAnalysisState,
    () =>
        new EncounterAnalysisState(
            Container.get(AppLogger),
            Container.get(AppRouter),
            Container.get(EncounterRepository),
            Container.get(EncounterAnalysisLoader),
            Container.get(EncounterAnalysisPresenter),
            Container.get(QueueState),
            Container.get(PipelineActivity),
            Container.get(PipelineLifecycle),
            Container.get(PatientListState),
        ),
);
