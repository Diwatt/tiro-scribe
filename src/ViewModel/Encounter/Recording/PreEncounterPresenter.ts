import { Container } from '@/Core/Container';
import { Localization } from '@/Localization';
import { HomeFormatter } from '@/ViewModel/Home/HomeFormatter';
import type { PatientPreviewView } from '@/ViewModel/Patient/Value/PatientPreviewView';
import { PatientSelectorView } from './Value/PatientSelectorView';
import { PreEncounterView } from './Value/PreEncounterView';

/** PreEncounterPresenter - the pre-encounter sheet wording: the real device
 * checks and the subject search view. */
export class PreEncounterPresenter {
    public constructor(
        private readonly localization: Localization,
        private readonly homeFormatter: HomeFormatter,
    ) {}

    public getBatteryCheck(batteryLevel: number | null): string | null {
        if (batteryLevel === null) {
            return null;
        }

        return this.localization.getLL().preEncounter.battery({ percent: Math.round(batteryLevel * 100) });
    }

    public getFreeSpaceCheck(availableDiskBytes: number | null): string | null {
        if (availableDiskBytes === null) {
            return null;
        }

        return this.homeFormatter.getFreeSpace(availableDiskBytes);
    }

    public getView(
        patients: readonly PatientPreviewView[],
        selectedPatientId: string | null,
        isManual: boolean,
        lastSummary: string | null,
        checks: readonly string[],
        isSelectorOpen: boolean,
        query: string,
    ): PreEncounterView {
        return new PreEncounterView(
            isManual,
            patients.length > 0,
            PreEncounterPresenter.findPatient(patients, selectedPatientId),
            lastSummary,
            checks,
            new PatientSelectorView(isSelectorOpen, PreEncounterPresenter.filterPatients(patients, query), query),
        );
    }

    private static filterPatients(patients: readonly PatientPreviewView[], query: string): readonly PatientPreviewView[] {
        const normalizedQuery = query.trim().toLocaleLowerCase();
        if (normalizedQuery.length === 0) {
            return patients;
        }

        return patients.filter((patient) => patient.name.toLocaleLowerCase().includes(normalizedQuery));
    }

    private static findPatient(patients: readonly PatientPreviewView[], patientId: string | null): PatientPreviewView | null {
        if (patientId === null) {
            return null;
        }

        return patients.find((patient) => patient.id === patientId) ?? null;
    }
}

Container.register(
    PreEncounterPresenter,
    () => new PreEncounterPresenter(Container.get(Localization), Container.get(HomeFormatter)),
);
