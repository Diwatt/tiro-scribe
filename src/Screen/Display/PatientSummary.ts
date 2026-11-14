import { PatientStatus } from './PatientStatus';

/** A patient row: pseudonym, last encounter, encounter metadata and pending status. */
export class PatientSummary {
    private constructor(
        public readonly id: string,
        public readonly name: string,
        public readonly lastSeen: string,
        public readonly meta: string,
        public readonly status: PatientStatus,
        public readonly statusLabel: string,
    ) {}

    public static create(
        id: string,
        name: string,
        lastSeen: string,
        meta: string,
        status: PatientStatus = PatientStatus.None,
        statusLabel = '',
    ): PatientSummary {
        return new PatientSummary(id, name, lastSeen, meta, status, statusLabel);
    }

    public getInitial(): string {
        return this.name.trim().split(' ').pop()?.charAt(0).toUpperCase() ?? '';
    }

    public hasStatus(): boolean {
        return this.status !== PatientStatus.None;
    }
}
