import type { Observable, ObservableObject } from '@legendapp/state';
import { observable } from '@legendapp/state';
import { AppLogger } from '@/Core/AppLogger';
import { AppRouter } from '@/Core/AppRouter';
import { Container } from '@/Core/Container';
import { Patient } from '@/Entity';
import { ErrorMessage } from '@/Exception';
import { RoutePath } from '@/Navigation';
import { PseudonymSuggester } from '@/Pipeline';
import { EncounterRepository, PatientRepository } from '@/Repository';
import { PatientListState } from '@/ViewModel/Patient/List/PatientListState';
import type { PatientPreviewView } from '@/ViewModel/Patient/Value/PatientPreviewView';
import { PatientStatus } from '@/ViewModel/Patient/Value/PatientStatus';
import type { ScreenLoad } from '@/ViewModel/ScreenLoad/ScreenLoad';
import { ScreenLoadState } from '@/ViewModel/ScreenLoad/ScreenLoadState';
import type { LoadedPatientIdentification } from './Value/LoadedPatientIdentification';
import { RepositoryCollection } from './Value/RepositoryCollection';
import type { PatientIdentificationView } from './Value/PatientIdentificationView';
import { PatientIdentificationLoader } from './PatientIdentificationLoader';
import { PatientIdentificationPresenter } from './PatientIdentificationPresenter';

/**
 * PatientIdentificationState - one provisional voice or one unnamed first
 * patient: the association to a confirmed patient (the screen then replaces
 * itself with that patient's sheet) and the new-patient naming path whose
 * three symbolic pseudonyms come from the local LLM.
 */
export class PatientIdentificationState {
    public readonly view$: ObservableObject<ScreenLoad<PatientIdentificationView>>;
    public readonly isSelectorOpen$: Observable<boolean> = observable(false);
    public readonly query$: Observable<string> = observable('');
    public readonly isNameZoneOpen$: Observable<boolean> = observable(false);
    public readonly proposals$: Observable<readonly string[]> = observable<readonly string[]>([]);
    public readonly isGenerating$: Observable<boolean> = observable(false);
    public readonly selectedProposal$: Observable<string | null> = observable<string | null>(null);
    public readonly freeName$: Observable<string> = observable('');
    public readonly isBusy$: Observable<boolean> = observable(false);
    public readonly error$: Observable<string | null> = observable<string | null>(null);

    private readonly loadState = new ScreenLoadState<PatientIdentificationView>();
    private loaded: LoadedPatientIdentification | null = null;
    private encounterUuid: string | null = null;
    private isProvisionalConfirmed = false;
    private suggestionController: AbortController | null = null;
    private suggestionRun = 0;

    public constructor(
        private readonly logger: AppLogger,
        private readonly appRouter: AppRouter,
        private readonly repositories: RepositoryCollection,
        private readonly patientListState: PatientListState,
        private readonly suggester: PseudonymSuggester,
        private readonly loader: PatientIdentificationLoader,
        private readonly presenter: PatientIdentificationPresenter,
    ) {
        this.view$ = this.loadState.load$;
    }

    /** Resolves the encounter recap, its subject and the optional closest subject. */
    public async load(encounterUuid: string): Promise<void> {
        this.dispose();
        this.encounterUuid = encounterUuid;
        this.loadState.showLoading();
        try {
            const loaded = await this.loader.load(encounterUuid);
            if (loaded === null) {
                this.appRouter.replace(RoutePath.HOME);

                return;
            }
            this.loaded = loaded;
            this.proposals$.set([...loaded.pseudonymProposals]);
            this.loadState.showReady(this.presenter.getView(loaded));
            if (!loaded.isProvisional && this.proposals$.get().length === 0) {
                void this.suggestNames();
            }
        } catch (error: unknown) {
            this.publishFailure('[PatientIdentificationState] load failed', encounterUuid, error);
        }
    }

    /** Associates the encounter with the closest subject, then replaces this screen with its sheet. */
    public async assignToClosest(): Promise<void> {
        const closestPatientId = this.loaded?.closest?.patientId ?? null;
        if (closestPatientId === null) {
            return;
        }
        await this.assignToPatient(closestPatientId);
    }

    /** Moves the encounter to a confirmed subject; the target's sheet replaces this screen. */
    public async assignToPatient(targetPatientId: string): Promise<void> {
        const encounterUuid = this.encounterUuid;
        if (encounterUuid === null || this.loaded === null) {
            return;
        }
        this.error$.set(null);
        this.isBusy$.set(true);
        try {
            await this.repositories.encounter.reassignPatientAndPruneProvisional(encounterUuid, targetPatientId);
            this.closeSelector();
            this.appRouter.replace(RoutePath.PATIENT, { patientUuid: targetPatientId });
        } catch (error: unknown) {
            this.publishError(
                '[PatientIdentificationState] association failed',
                encounterUuid,
                error,
                this.presenter.getAssociationFailureMessage(),
            );
        } finally {
            this.isBusy$.set(false);
        }
    }

    public closeSelector(): void {
        this.isSelectorOpen$.set(false);
        this.query$.set('');
    }

    public dispose(): void {
        this.stopSuggestion();
        this.encounterUuid = null;
        this.loaded = null;
        this.isProvisionalConfirmed = false;
        this.closeSelector();
        this.isNameZoneOpen$.set(false);
        this.proposals$.set([]);
        this.selectedProposal$.set(null);
        this.freeName$.set('');
        this.isBusy$.set(false);
        this.error$.set(null);
    }

    /** The chosen name, free text first: null while nothing usable is entered. */
    public getChosenName(): string | null {
        const free = this.freeName$.get().trim();
        if (free !== '') {
            return free.length <= Patient.MEMORABLE_LABEL_MAX_LENGTH ? free : null;
        }

        return this.selectedProposal$.get();
    }

    /** The confirmed subjects the selector offers, filtered by the search query. */
    public getAssignablePatients(): PatientPreviewView[] {
        const currentId = this.loaded?.patientUuid ?? null;
        const query = this.query$.get().trim().toLocaleLowerCase();

        return this.patientListState.patients$
            .get()
            .filter(
                (patient) =>
                    patient.id !== currentId &&
                    patient.status !== PatientStatus.NewVoice &&
                    (query.length === 0 || patient.name.toLocaleLowerCase().includes(query)),
            );
    }

    /** The closest subject's row once the subjects are loaded: its encounters and its last date. */
    public getClosestPatient(): PatientPreviewView | null {
        const closestId = this.loaded?.closest?.patientId ?? null;

        return this.patientListState.patients$.get().find((patient) => patient.id === closestId) ?? null;
    }

    public goBack(): void {
        this.appRouter.back();
    }

    /** Opens the selector sheet over the confirmed subjects. */
    public async openSelector(): Promise<void> {
        if (!(this.loaded?.isProvisional ?? false)) {
            return;
        }
        this.isSelectorOpen$.set(true);
        await this.patientListState.load();
    }

    /** Reveals the new-subject path: confirms a provisional subject once, then asks the local LLM for pseudonyms. */
    public async openNameZone(): Promise<void> {
        const loaded = this.loaded;
        if (loaded === null || !this.canOpenNameZone()) {
            return;
        }
        this.error$.set(null);
        if (loaded.isProvisional && !this.isProvisionalConfirmed) {
            const isConfirmed = await this.confirmProvisionalPatient();
            if (!isConfirmed) {
                return;
            }
        }
        this.isNameZoneOpen$.set(true);
        if (this.proposals$.get().length === 0) {
            await this.suggestNames();
        }
    }

    /** Keeps the numbered pseudonym: the subject was already confirmed, nothing is written. */
    public keepPseudonym(): void {
        this.appRouter.back();
    }

    public async retry(): Promise<void> {
        const encounterUuid = this.encounterUuid;
        if (encounterUuid === null) {
            return;
        }
        await this.load(encounterUuid);
    }

    public selectProposal(name: string): void {
        this.selectedProposal$.set(name);
        this.freeName$.set('');
    }

    /** Typing a name of one's own drops the suggestion in flight: the model is released at once. */
    public setFreeName(value: string): void {
        this.freeName$.set(value);
        this.selectedProposal$.set(null);
        if (value.trim() !== '' && this.isGenerating$.get()) {
            this.stopSuggestion();
        }
    }

    public setQuery(query: string): void {
        this.query$.set(query);
    }

    /** Asks for three new symbolic pseudonyms; without a summary, nothing is requested. */
    public async suggestNames(): Promise<void> {
        if (this.isGenerating$.get()) {
            return;
        }
        this.selectedProposal$.set(null);
        const loaded = this.loaded;
        const summaryText = loaded?.summaryParagraphs.join('\n\n') ?? '';
        if (loaded === null || summaryText.trim() === '') {
            this.proposals$.set([]);

            return;
        }
        await this.runSuggestion(loaded, summaryText);
    }

    /** Persists the chosen name — nothing is written before this explicit action. */
    public async saveName(): Promise<void> {
        const chosen = this.getChosenName();
        const patientUuid = this.loaded?.patientUuid ?? null;
        if (chosen === null || patientUuid === null || this.isBusy$.get()) {
            return;
        }
        this.error$.set(null);
        this.isBusy$.set(true);
        try {
            await this.repositories.patient.setMemorableLabel(patientUuid, chosen);
            this.appRouter.back();
        } catch (error: unknown) {
            this.publishError(
                '[PatientIdentificationState] save failed',
                patientUuid,
                error,
                this.presenter.getSaveFailureMessage(),
            );
        } finally {
            this.isBusy$.set(false);
        }
    }

    /** True while the zone is closed and an identification is loaded. */
    private canOpenNameZone(): boolean {
        if (this.isNameZoneOpen$.get() || this.isBusy$.get()) {
            return false;
        }

        return this.loaded !== null;
    }

    // ast-grep-ignore: boolean-method-prefix — a command reporting whether the provisional subject was confirmed, not a predicate
    private async confirmProvisionalPatient(): Promise<boolean> {
        const encounterUuid = this.encounterUuid;
        if (encounterUuid === null) {
            return false;
        }
        this.isBusy$.set(true);
        try {
            await this.repositories.encounter.confirmProvisionalPatient(encounterUuid);
            this.isProvisionalConfirmed = true;

            return true;
        } catch (error: unknown) {
            this.publishError(
                '[PatientIdentificationState] confirmation failed',
                encounterUuid,
                error,
                this.presenter.getConfirmationFailureMessage(),
            );

            return false;
        } finally {
            this.isBusy$.set(false);
        }
    }

    /** Closes a still-current run: its controller and its generating flag go. */
    private finishSuggestion(run: number): void {
        if (run !== this.suggestionRun) {
            return;
        }
        this.suggestionController = null;
        this.isGenerating$.set(false);
    }

    private publishError(label: string, encounterUuid: string, error: unknown, message: string): void {
        this.logger.error(label, { encounterUuid, message: ErrorMessage.describe(error) });
        this.error$.set(message);
    }

    private publishFailure(label: string, encounterUuid: string, error: unknown): void {
        this.logger.error(label, { encounterUuid, message: ErrorMessage.describe(error) });
        this.loadState.showFailed(this.presenter.getFailureMessage());
    }

    /** Publishes what a still-current run answered: a stop or a newer run wins. */
    private publishProposals(run: number, names: readonly string[]): void {
        if (run === this.suggestionRun) {
            this.proposals$.set([...names]);
        }
    }

    /** One suggestion pass, with its own abort controller and run number: a
     * stop or a newer pass wins over its late answer. */
    private async runSuggestion(loaded: LoadedPatientIdentification, summaryText: string): Promise<void> {
        const run = this.suggestionRun + 1;
        this.suggestionRun = run;
        const controller = new AbortController();
        this.suggestionController = controller;
        this.isGenerating$.set(true);
        try {
            const names = await this.suggester.suggest(
                summaryText,
                loaded.encounter.getLanguageTag(),
                controller.signal,
            );
            this.publishProposals(run, names);
        } catch (error: unknown) {
            this.logger.warn('[PatientIdentificationState] name suggestion failed', {
                message: ErrorMessage.describe(error),
            });
            this.publishProposals(run, []);
        } finally {
            this.finishSuggestion(run);
        }
    }

    /** Drops the suggestion in flight: its late answer is ignored and the model is released. */
    private stopSuggestion(): void {
        this.suggestionRun += 1;
        this.suggestionController?.abort();
        this.suggestionController = null;
        this.isGenerating$.set(false);
    }
}

Container.register(
    PatientIdentificationState,
    () =>
        new PatientIdentificationState(
            Container.get(AppLogger),
            Container.get(AppRouter),
            new RepositoryCollection(Container.get(EncounterRepository), Container.get(PatientRepository)),
            Container.get(PatientListState),
            Container.get(PseudonymSuggester),
            Container.get(PatientIdentificationLoader),
            Container.get(PatientIdentificationPresenter),
        ),
);
