import { PatientStatus } from './PatientStatus';

/** A patient row: pseudonym, avatar initial, last encounter, encounter metadata and pending status. */
export class PatientPreviewView {
    public constructor(
        public readonly id: string,
        public readonly name: string,
        public readonly patientInitial: string,
        public readonly lastSeen: string,
        public readonly meta: string,
        public readonly status: PatientStatus = PatientStatus.None,
        public readonly statusLabel: string = '',
    ) {}

    public hasStatus(): boolean {
        return this.status !== PatientStatus.None;
    }
}
