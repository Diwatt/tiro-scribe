import type { ObservableObject } from '@legendapp/state';
import { AppLogger } from '@/Core/AppLogger';
import { AppRouter } from '@/Core/AppRouter';
import { Container } from '@/Core/Container';
import { ErrorMessage } from '@/Exception';
import { RoutePath } from '@/Navigation';
import type { PatientSheetView } from '@/ViewModel/Patient/Sheet/Value/PatientSheetView';
import type { ScreenLoad } from '@/ViewModel/ScreenLoad/ScreenLoad';
import { ScreenLoadState } from '@/ViewModel/ScreenLoad/ScreenLoadState';
import { PatientSheetLoader } from './PatientSheetLoader';
import { PatientSheetPresenter } from './PatientSheetPresenter';
import type { LoadedPatientSheet } from './Value/LoadedPatientSheet';

/**
 * PatientSheetState - one patient's sheet: loads it through PatientSheetLoader
 * and owns its navigation. The note has no persistence yet, so the sheet never
 * shows it.
 */
export class PatientSheetState {
    public readonly view$: ObservableObject<ScreenLoad<PatientSheetView>>;

    private readonly loadState = new ScreenLoadState<PatientSheetView>();
    private loaded: LoadedPatientSheet | null = null;
    private patientUuid: string | null = null;

    public constructor(
        private readonly loader: PatientSheetLoader,
        private readonly presenter: PatientSheetPresenter,
        private readonly logger: AppLogger,
        private readonly appRouter: AppRouter,
    ) {
        this.view$ = this.loadState.load$;
    }

    public goBack(): void {
        this.appRouter.back();
    }

    public async load(patientUuid: string): Promise<void> {
        this.patientUuid = patientUuid;
        this.loaded = null;
        this.loadState.showLoading();
        try {
            const loaded = await this.loader.load(patientUuid);
            this.loaded = loaded;
            this.loadState.showReady(this.presenter.getView(loaded));
        } catch (error: unknown) {
            this.publishFailure(patientUuid, error);
        }
    }

    /** A readable encounter opens on its transcript, the others on their analysis follow-up. */
    public openEncounter(encounterUuid: string): void {
        const target = this.loaded?.encounters.find((candidate) => candidate.encounter.getUuid() === encounterUuid);
        if (target !== undefined && !target.isReadable) {
            this.appRouter.open(RoutePath.ANALYSIS, { encounterUuid });

            return;
        }
        this.appRouter.open(RoutePath.ENCOUNTER, { encounterUuid });
    }

    public openLastEncounter(): void {
        const lastEncounter = this.loaded?.getLastEncounter() ?? null;
        if (lastEncounter === null) {
            return;
        }
        const encounterUuid = lastEncounter.encounter.getUuid();
        if (lastEncounter.isReadable) {
            this.appRouter.open(RoutePath.ENCOUNTER, { encounterUuid });

            return;
        }
        this.appRouter.open(RoutePath.ANALYSIS, { encounterUuid });
    }

    /** Opens the naming screen for the last encounter of a subject that has no label yet. */
    public openName(): void {
        const loaded = this.loaded;
        const lastEncounter = loaded?.getLastEncounter() ?? null;
        if (loaded === null || lastEncounter === null || !loaded.canName()) {
            return;
        }
        this.appRouter.open(RoutePath.IDENTIFICATION, { encounterUuid: lastEncounter.encounter.getUuid() });
    }

    public openSubjectSearch(): void {
        if (this.patientUuid === null) {
            return;
        }
        this.appRouter.open(RoutePath.PATIENT_SEARCH, { patientUuid: this.patientUuid });
    }

    public openVoiceHistory(): void {
        if (this.patientUuid === null) {
            return;
        }
        this.appRouter.open(RoutePath.VOICE_HISTORY, { patientUuid: this.patientUuid });
    }

    public async retry(): Promise<void> {
        const patientUuid = this.patientUuid;
        if (patientUuid === null) {
            return;
        }
        await this.load(patientUuid);
    }

    private publishFailure(patientUuid: string, error: unknown): void {
        this.logger.error('[PatientSheetState] load failed', {
            patientUuid,
            message: ErrorMessage.describe(error),
        });
        this.loadState.showFailed(this.presenter.getFailureMessage());
    }
}

Container.register(
    PatientSheetState,
    () =>
        new PatientSheetState(
            Container.get(PatientSheetLoader),
            Container.get(PatientSheetPresenter),
            Container.get(AppLogger),
            Container.get(AppRouter),
        ),
);
