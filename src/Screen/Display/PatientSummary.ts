import { PatientStatus } from './PatientStatus';

/** A patient row: pseudonym, last encounter, encounter metadata and pending status. */
export class PatientSummary {
    public constructor(
        public readonly id: string,
        public readonly name: string,
        public readonly lastSeen: string,
        public readonly meta: string,
        public readonly status: PatientStatus = PatientStatus.None,
        public readonly statusLabel: string = '',
    ) {}

    public getInitial(): string {
        return this.name.trim().split(' ').pop()?.charAt(0).toUpperCase() ?? '';
    }

    public hasStatus(): boolean {
        return this.status !== PatientStatus.None;
    }
}
