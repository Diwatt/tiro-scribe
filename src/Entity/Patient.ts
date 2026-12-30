import { defineEntity, p } from '@mikro-orm/core';
import type { Dayjs } from 'dayjs';
import dayjs from 'dayjs';
import { v4 as uuidv4 } from 'uuid';
import { DayjsType } from '@/Database/DayjsType';
import { InvalidMemorableLabelException } from '@/Exception/InvalidMemorableLabelException';
import { VectorMath } from '@/Math';
import { PatientRepository } from '@/Repository/PatientRepository';

/**
 * Patient entity: one row per patient (client), shared across sessions - the multi-session identity
 * is the biocode. Encounters point at their patient (Encounter.patientId); a patient never points
 * at one encounter. No real names stored: an optional memorable label names the subject in the UI.
 * Therapist is on Encounter.therapistId, not in this table.
 */
const Schema = defineEntity({
    name: 'Patient',
    tableName: 'patients',
    repository: () => PatientRepository,
    properties: {
        /** Projected-voice biocode (from Biocode service), the JSON numeric array Biocode persists as. */
        biocode: p.json<number[]>().onCreate(() => []),
        /** Speaker model version the stored biocode was measured with ('' for legacy rows). */
        biocodeModelVersion: p.string().default(''),
        /** Cumulative weight of the confirmed sessions folded into the biocode (legacy rows count as 1). */
        biocodeWeight: p.float().default(1),
        /** UTC, stored as ISO string. */
        createdAt: p.type(DayjsType).onCreate(() => dayjs.utc()),
        /** Monotone display rank allocated at creation: deleting a provisional patient never renumbers the others. */
        displayRank: p.integer().default(0),
        /** A provisional patient waits for the user confirmation of its first voice; legacy rows are confirmed. */
        isConfirmed: p.boolean().default(true),
        /** Optional symbolic name chosen by the therapist, never an identity; null keeps the numbered pseudonym.
         * Nullable column added by the additive schema sync: legacy rows read null. */
        memorableLabel: p.string().length(60).strictNullable(),
        /** Server-assigned patient UUID after recognition; null until then. */
        serverPatientUuid: p.string().length(36).nullable(),
        /** UTC, stored as ISO string. */
        updatedAt: p
            .type(DayjsType)
            .onCreate(() => dayjs.utc())
            .onUpdate(() => dayjs.utc()),
        uuid: p
            .uuid()
            .length(36)
            .primary()
            .onCreate(() => uuidv4()),
    },
});

type PatientInput = Partial<
    Pick<
        Patient,
        | 'uuid'
        | 'biocode'
        | 'biocodeModelVersion'
        | 'biocodeWeight'
        | 'createdAt'
        | 'displayRank'
        | 'isConfirmed'
        | 'memorableLabel'
        | 'serverPatientUuid'
        | 'updatedAt'
    >
>;

export class Patient extends Schema.class {
    public static readonly MEMORABLE_LABEL_MAX_LENGTH = 60;


    public constructor(data: PatientInput = {}) {
        super();
        this.biocode = [];
        this.biocodeModelVersion = '';
        this.biocodeWeight = 1;
        this.createdAt = dayjs.utc();
        this.displayRank = 0;
        this.isConfirmed = true;
        this.memorableLabel = null;
        this.serverPatientUuid = null;
        this.updatedAt = dayjs.utc();
        this.uuid = uuidv4();
        Object.assign(this, data);
    }

    public getBiocode(): number[] {
        return this.biocode;
    }

    public getBiocodeModelVersion(): string {
        return this.biocodeModelVersion;
    }

    public getBiocodeWeight(): number {
        return this.biocodeWeight ?? 1;
    }

    public getCreatedAt(): Dayjs {
        return this.createdAt;
    }

    public getDisplayRank(): number {
        return this.displayRank ?? 0;
    }

    // ast-grep-ignore: boolean-method-prefix — MikroORM persists the isConfirmed column; the getter cannot share its name
    public getIsConfirmed(): boolean {
        return this.isConfirmed;
    }

    /** The stored label, trimmed; a blank stored row (legacy data) reads as no label. */
    public getMemorableLabel(): string | null {
        const trimmed = (this.memorableLabel ?? '').trim();
        if (trimmed === '') {
            return null;
        }

        return trimmed;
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

    /** Folds one confirmed session biocode into the cumulative unit biocode,
     * weighted by the session weight and renormalized; provisional patients
     * never absorb a session. */
    public mergeBiocode(vector: readonly number[], weight: number): void {
        if (!this.getIsConfirmed()) {
            return;
        }
        const stored = this.biocode ?? [];
        const addedWeight = Math.max(weight, 0);
        if (stored.length === 0) {
            this.biocode = [...vector];
            this.biocodeWeight = Math.max(addedWeight, 1);
            this.updatedAt = dayjs.utc();

            return;
        }
        const previousWeight = Math.max(this.getBiocodeWeight(), 1);
        this.biocode = VectorMath.getWeightedMean(stored, previousWeight, vector, addedWeight);
        this.biocodeWeight = previousWeight + addedWeight;
        this.updatedAt = dayjs.utc();
    }

    public setBiocode(value: number[]): void {
        this.biocode = value;
    }

    public setBiocodeModelVersion(value: string): void {
        this.biocodeModelVersion = value;
    }

    public setBiocodeWeight(value: number): void {
        this.biocodeWeight = value;
    }

    public setCreatedAt(value: Dayjs): void {
        this.createdAt = value;
    }

    public setDisplayRank(value: number): void {
        this.displayRank = value;
    }

    public setIsConfirmed(value: boolean): void {
        this.isConfirmed = value;
    }

    /** Stores the trimmed symbolic label; a blank value clears it. Never touches displayRank. */
    public setMemorableLabel(value: string | null): void {
        const trimmed = (value ?? '').trim();
        if (trimmed.length > Patient.MEMORABLE_LABEL_MAX_LENGTH) {
            throw new InvalidMemorableLabelException(trimmed, Patient.MEMORABLE_LABEL_MAX_LENGTH);
        }
        this.memorableLabel = trimmed === '' ? null : trimmed;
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

Schema.setClass(Patient);
