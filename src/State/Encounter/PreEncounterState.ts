import type { Observable } from '@legendapp/state';
import { observable } from '@legendapp/state';
import { AppLogger } from '@/Core/AppLogger';
import { AppRouter } from '@/Core/AppRouter';
import { Container } from '@/Core/Container';
import type { EncounterSummary } from '@/Entity';
import { Localization } from '@/Localization';
import { SystemDeviceStateReader } from '@/Pipeline';
import { EncounterRepository } from '@/Repository/EncounterRepository';
import { HomeState } from '@/State/Home/HomeState';
import { EncounterScreenFormatter, type PatientSummary } from '@/ViewData';
import { PatientListState } from '../Patient/PatientListState';

/** PreEncounterState - the sheet shown before a capture: mode, chosen
 * subject with its last summary, real device checks and the recording start. */
export class PreEncounterState {
    public static readonly RECORDING_PATH = '/main/recording?autoStart=true';

    public readonly patients: Observable<PatientSummary[]>;
    public readonly isManual: Observable<boolean> = observable(false);
    public readonly isSelectorOpen: Observable<boolean> = observable(false);
    public readonly selectedPatientId: Observable<string | null> = observable<string | null>(null);
    public readonly lastSummary: Observable<string | null> = observable<string | null>(null);
    public readonly checks: Observable<string[]> = observable<string[]>([]);
    public readonly query: Observable<string> = observable('');

    public constructor(
        private readonly appRouter: AppRouter,
        private readonly patientList: PatientListState,
        private readonly encounterRepository: EncounterRepository,
        private readonly homeState: HomeState,
        private readonly screenFormatter: EncounterScreenFormatter,
        private readonly deviceStateReader: SystemDeviceStateReader,
        private readonly localization: Localization,
        private readonly logger: AppLogger,
    ) {
        this.patients = patientList.patients;
    }

    public closeSelector(): void {
        this.isSelectorOpen.set(false);
        if (this.isManual.get() && this.selectedPatientId.get() === null) {
            this.isManual.set(false);
        }
    }

    public getSelectedPatient(): PatientSummary | null {
        const patientId = this.selectedPatientId.get();
        if (patientId === null) {
            return null;
        }

        return this.patients.get().find((patient) => patient.id === patientId) ?? null;
    }

    public getVisiblePatients(): PatientSummary[] {
        const query = this.query.get().trim().toLocaleLowerCase();
        const patients = this.patients.get();
        if (query.length === 0) {
            return patients;
        }

        return patients.filter((patient) => patient.name.toLocaleLowerCase().includes(query));
    }

    public hasPatients(): boolean {
        return this.patients.get().length > 0;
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
        this.isSelectorOpen.set(true);
    }

    public async selectPatient(patientId: string): Promise<void> {
        this.isManual.set(true);
        this.selectedPatientId.set(patientId);
        this.isSelectorOpen.set(false);
        this.query.set('');
        await this.refreshLastSummary(patientId);
    }

    public setMode(isManual: boolean): void {
        if (isManual && !this.hasPatients()) {
            return;
        }
        this.isManual.set(isManual);
        if (!isManual) {
            this.clearSelection();
            this.isSelectorOpen.set(false);

            return;
        }
        this.isSelectorOpen.set(this.selectedPatientId.get() === null);
    }

    public setQuery(query: string): void {
        this.query.set(query);
    }

    public start(): void {
        if (this.homeState.isRecordingBlocked()) {
            return;
        }
        const selectedPatient = this.getSelectedPatient();
        const patientQuery = selectedPatient === null ? '' : `&patientId=${encodeURIComponent(selectedPatient.id)}`;
        this.appRouter.replace(`${PreEncounterState.RECORDING_PATH}${patientQuery}`);
    }

    private clearSelection(): void {
        this.selectedPatientId.set(null);
        this.lastSummary.set(null);
    }

    private getFirstParagraphOf(summary: EncounterSummary | null): string | null {
        if (summary === null || !summary.isComplete) {
            return null;
        }
        const paragraph = summary.getText().trim().split(/\n\n+/)[0]?.trim() ?? '';

        return paragraph.length === 0 ? null : paragraph;
    }

    private async getBatteryCheck(): Promise<string | null> {
        try {
            const deviceState = await this.deviceStateReader.read();
            if (deviceState.batteryLevel === null) {
                return null;
            }

            return this.localization.getLL().preEncounter.battery({
                percent: Math.round(deviceState.batteryLevel * 100),
            });
        } catch (error: unknown) {
            const message = error instanceof Error ? error.message : String(error);
            this.logger.warn('[PreEncounterState] battery check failed', { message });

            return null;
        }
    }

    private getFreeSpaceCheck(): string | null {
        const availableDiskBytes = this.homeState.availableDiskBytes.get();
        if (availableDiskBytes === null) {
            return null;
        }

        return this.screenFormatter.getFreeSpaceOf(availableDiskBytes);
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
        this.checks.set(checks);
    }

    private async refreshLastSummary(patientId: string): Promise<void> {
        try {
            const encounters = await this.encounterRepository.findByPatient(patientId);
            for (const encounter of encounters) {
                const summary = await this.encounterRepository.findEncounterSummary(encounter.getUuid());
                const paragraph = this.getFirstParagraphOf(summary);
                if (paragraph !== null) {
                    this.lastSummary.set(paragraph);

                    return;
                }
            }
            this.lastSummary.set(null);
        } catch (error: unknown) {
            const message = error instanceof Error ? error.message : String(error);
            this.lastSummary.set(null);
            this.logger.warn('[PreEncounterState] last summary unreadable', { patientId, message });
        }
    }

    private reset(): void {
        this.isManual.set(false);
        this.isSelectorOpen.set(false);
        this.selectedPatientId.set(null);
        this.lastSummary.set(null);
        this.query.set('');
        this.checks.set([]);
    }
}

Container.register(
    PreEncounterState,
    () =>
        new PreEncounterState(
            Container.get(AppRouter),
            Container.get(PatientListState),
            Container.get(EncounterRepository),
            Container.get(HomeState),
            Container.get(EncounterScreenFormatter),
            Container.get(SystemDeviceStateReader),
            Container.get(Localization),
            Container.get(AppLogger),
        ),
);
