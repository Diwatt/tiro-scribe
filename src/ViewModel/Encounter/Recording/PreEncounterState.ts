import type { Observable, ObservableComputed } from '@legendapp/state';
import { computed, observable } from '@legendapp/state';
import { AppLogger } from '@/Core/AppLogger';
import { AppRouter } from '@/Core/AppRouter';
import { Container } from '@/Core/Container';
import type { EncounterSummary } from '@/Entity';
import { ErrorMessage } from '@/Exception';
import { RoutePath } from '@/Navigation';
import { SystemDeviceStateReader } from '@/Pipeline';
import { EncounterRepository } from '@/Repository/EncounterRepository';
import { DeviceMonitor } from '@/ViewModel/Device/DeviceMonitor';
import type { DiskSpaceAvailability } from '@/ViewModel/Device/DiskSpaceAvailability';
import { ModelInstallState } from '@/ViewModel/Model/ModelInstallState';
import type { RecordingReadiness } from '@/ViewModel/Model/RecordingReadiness';
import { PatientListState } from '@/ViewModel/Patient/List/PatientListState';
import type { PatientRowView } from '@/ViewModel/Patient/Value/PatientRowView';
import { PreEncounterPresenter } from './PreEncounterPresenter';
import type { PreEncounterView } from './Value/PreEncounterView';

/** PreEncounterState - the sheet shown before a capture: mode, chosen
 * subject with its last summary, real device checks and the recording start. */
export class PreEncounterState {
    public readonly patients$: Observable<PatientRowView[]>;
    public readonly isManual$: Observable<boolean> = observable(false);
    public readonly isSelectorOpen$: Observable<boolean> = observable(false);
    public readonly selectedPatientId$: Observable<string | null> = observable<string | null>(null);
    public readonly lastSummary$: Observable<string | null> = observable<string | null>(null);
    public readonly checks$: Observable<string[]> = observable<string[]>([]);
    public readonly query$: Observable<string> = observable('');
    public readonly view$: ObservableComputed<PreEncounterView>;

    public constructor(
        private readonly appRouter: AppRouter,
        private readonly patientList: PatientListState,
        private readonly encounterRepository: EncounterRepository,
        private readonly recordingReadiness: RecordingReadiness,
        private readonly diskSpace: DiskSpaceAvailability,
        private readonly deviceStateReader: SystemDeviceStateReader,
        private readonly presenter: PreEncounterPresenter,
        private readonly logger: AppLogger,
    ) {
        this.patients$ = patientList.patients$;
        this.view$ = computed(() =>
            this.presenter.getView(
                this.patients$.get(),
                this.selectedPatientId$.get(),
                this.isManual$.get(),
                this.lastSummary$.get(),
                this.checks$.get(),
                this.isSelectorOpen$.get(),
                this.query$.get(),
            ),
        );
    }

    public closeSelector(): void {
        this.isSelectorOpen$.set(false);
        if (this.isManual$.get() && this.selectedPatientId$.get() === null) {
            this.isManual$.set(false);
        }
    }

    public goBack(): void {
        this.appRouter.back();
    }

    public async load(): Promise<void> {
        this.reset();
        await this.patientList.load();
        await this.refreshChecks();
    }

    public openSelector(): void {
        if (!this.hasPatients()) {
            return;
        }
        this.isSelectorOpen$.set(true);
    }

    public async selectPatient(patientId: string): Promise<void> {
        this.isManual$.set(true);
        this.selectedPatientId$.set(patientId);
        this.isSelectorOpen$.set(false);
        this.query$.set('');
        await this.refreshLastSummary(patientId);
    }

    public setMode(isManual: boolean): void {
        if (isManual && !this.hasPatients()) {
            return;
        }
        this.isManual$.set(isManual);
        if (!isManual) {
            this.clearSelection();
            this.isSelectorOpen$.set(false);

            return;
        }
        this.isSelectorOpen$.set(this.selectedPatientId$.get() === null);
    }

    public setQuery(query: string): void {
        this.query$.set(query);
    }

    public start(): void {
        if (this.recordingReadiness.isRecordingBlocked()) {
            return;
        }
        const selectedPatient = this.view$.get().patient;
        this.appRouter.replace(RoutePath.RECORDING, {
            autoStart: true,
            patientId: selectedPatient === null ? null : selectedPatient.id,
        });
    }

    private clearSelection(): void {
        this.selectedPatientId$.set(null);
        this.lastSummary$.set(null);
    }

    private getFirstParagraph(summary: EncounterSummary | null): string | null {
        if (summary === null || !summary.isComplete) {
            return null;
        }
        const paragraph = summary.getText().trim().split(/\n\n+/)[0]?.trim() ?? '';

        return paragraph.length === 0 ? null : paragraph;
    }

    private async getBatteryCheck(): Promise<string | null> {
        try {
            const deviceState = await this.deviceStateReader.read();

            return this.presenter.getBatteryCheck(deviceState.batteryLevel);
        } catch (error: unknown) {
            const message = ErrorMessage.describe(error);
            this.logger.warn('[PreEncounterState] battery check failed', { message });

            return null;
        }
    }

    private getFreeSpaceCheck(): string | null {
        return this.presenter.getFreeSpaceCheck(this.diskSpace.getAvailableDiskBytes());
    }

    private hasPatients(): boolean {
        return this.patients$.get().length > 0;
    }

    private async refreshChecks(): Promise<void> {
        const checks: string[] = [];
        const batteryCheck = await this.getBatteryCheck();
        if (batteryCheck !== null) {
            checks.push(batteryCheck);
        }
        const freeSpaceCheck = this.getFreeSpaceCheck();
        if (freeSpaceCheck !== null) {
            checks.push(freeSpaceCheck);
        }
        this.checks$.set(checks);
    }

    private async refreshLastSummary(patientId: string): Promise<void> {
        try {
            const encounters = await this.encounterRepository.findByPatient(patientId);
            for (const encounter of encounters) {
                const summary = await this.encounterRepository.findEncounterSummary(encounter.getUuid());
                const paragraph = this.getFirstParagraph(summary);
                if (paragraph !== null) {
                    this.lastSummary$.set(paragraph);

                    return;
                }
            }
            this.lastSummary$.set(null);
        } catch (error: unknown) {
            const message = ErrorMessage.describe(error);
            this.lastSummary$.set(null);
            this.logger.warn('[PreEncounterState] last summary unreadable', { patientId, message });
        }
    }

    private reset(): void {
        this.isManual$.set(false);
        this.isSelectorOpen$.set(false);
        this.selectedPatientId$.set(null);
        this.lastSummary$.set(null);
        this.query$.set('');
        this.checks$.set([]);
    }
}

Container.register(
    PreEncounterState,
    () =>
        new PreEncounterState(
            Container.get(AppRouter),
            Container.get(PatientListState),
            Container.get(EncounterRepository),
            Container.get(ModelInstallState),
            Container.get(DeviceMonitor),
            Container.get(SystemDeviceStateReader),
            Container.get(PreEncounterPresenter),
            Container.get(AppLogger),
        ),
);
