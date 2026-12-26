import { defineEntity, p } from '@mikro-orm/core';
import dayjs from 'dayjs';
import type { Dayjs } from 'dayjs';
import utc from 'dayjs/plugin/utc';
import { v4 as uuidv4 } from 'uuid';
import { DayjsType } from '@/Database/DayjsType';
import { PatientRepository } from '@/Repository/PatientRepository';

dayjs.extend(utc);

/**
 * Patient entity: one row per patient (client), shared across sessions - the multi-session identity
 * is the biocode. Encounters point at their patient (Encounter.patientId); a patient never points
 * at one encounter. No names stored. Therapist is on Encounter.therapistId, not in this table.
 */
const PatientSchema = defineEntity({
    name: 'Patient',
    tableName: 'patients',
    repository: () => PatientRepository,
    properties: {
        /** Projected-voice biocode (from Biocode service), the JSON numeric array Biocode persists as. */
        biocode: p.json<number[]>().onCreate(() => []),
        /** Speaker model version the stored biocode was measured with ('' for legacy rows). */
        biocodeModelVersion: p.string().default(''),
        /** UTC, stored as ISO string. */
        createdAt: p.type(DayjsType).onCreate(() => dayjs.utc()),
        /** Server-assigned patient UUID after recognition; null until then. */
        serverPatientUuid: p.string().length(36).nullable(),
        /** UTC, stored as ISO string. */
        updatedAt: p.type(DayjsType).onCreate(() => dayjs.utc()),
        uuid: p.uuid().length(36).primary().onCreate(() => uuidv4()),
    },
});

export class Patient extends PatientSchema.class {
    public constructor(data: Partial<Patient> = {}) {
        super();
        this.uuid = data.uuid ?? uuidv4();
        this.biocode = data.biocode ?? [];
        this.biocodeModelVersion = data.biocodeModelVersion ?? '';
        this.createdAt = data.createdAt ?? dayjs.utc();
        this.serverPatientUuid = data.serverPatientUuid ?? null;
        this.updatedAt = data.updatedAt ?? dayjs.utc();
    }

    public getBiocode(): number[] {
        return this.biocode;
    }

    public getBiocodeModelVersion(): string {
        return this.biocodeModelVersion;
    }

    public getCreatedAt(): Dayjs {
        return this.createdAt;
    }

    public getServerPatientUuid(): string | null {
        return this.serverPatientUuid ?? null;
    }

    public getUpdatedAt(): Dayjs {
        return this.updatedAt;
    }

    public getUuid(): string {
        return this.uuid;
    }

    public setBiocode(value: number[]): void {
        this.biocode = value;
    }

    public setBiocodeModelVersion(value: string): void {
        this.biocodeModelVersion = value;
    }

    public setCreatedAt(value: Dayjs): void {
        this.createdAt = value;
    }

    public setServerPatientUuid(value: string | null): void {
        this.serverPatientUuid = value;
    }

    public setUpdatedAt(value: Dayjs): void {
        this.updatedAt = value;
    }

    public setUuid(value: string): void {
        this.uuid = value;
    }
}

PatientSchema.setClass(Patient);
