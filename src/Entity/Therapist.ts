import { defineEntity, p } from '@mikro-orm/core';
import { v4 as uuidv4 } from 'uuid';
import { TherapistRepository } from '@/Repository/TherapistRepository';

/**
 * Therapist entity: pure domain object (schema + data).
 * Creation is in TherapistAccountCreator; the vault opening lives in the keyfile.
 */
const Schema = defineEntity({
    name: 'Therapist',
    tableName: 'therapists',
    repository: () => TherapistRepository,
    properties: {
        biocode: p.json<number[]>().onCreate(() => []),
        /** Speaker model version the stored biocode/far vector were measured with ('' for legacy rows). */
        biocodeModelVersion: p.string().default(''),
        /** SQL default required: the additive ALTER TABLE must survive the rows already stored. */
        farVector: p
            .json<number[]>()
            .default('[]')
            .onCreate(() => []),
        email: p.string().default(''),
        /** Working language of the sessions; the encounter language is prefilled from it. */
        defaultLanguageTag: p.string().default('fr'),
        /** When the queue may run: 'asap', 'charging' or 'night'. New phones transcribe dosed, like before. */
        processingTiming: p.string().default('asap'),
        /** The pipeline prepares the clinical summary automatically; off means on demand from the encounter. */
        isSummaryPrepared: p.boolean().default(true),
        /** A notification fires when the queue finishes an encounter; delivery needs a notifier that does not exist yet. */
        isNotifyWhenReady: p.boolean().default(false),
        name: p.string().nullable(),
        qualification: p.string().nullable(),
        therapyMethod: p.string().nullable(),
        uuid: p
            .uuid()
            .length(36)
            .primary()
            .onCreate(() => uuidv4()),
        yearsOfExperience: p.integer().nullable(),
    },
});

type TherapistInput = Partial<
    Pick<
        Therapist,
        | 'uuid'
        | 'biocode'
        | 'biocodeModelVersion'
        | 'farVector'
        | 'email'
        | 'defaultLanguageTag'
        | 'processingTiming'
        | 'isSummaryPrepared'
        | 'isNotifyWhenReady'
        | 'name'
        | 'qualification'
        | 'therapyMethod'
        | 'yearsOfExperience'
    >
>;

export class Therapist extends Schema.class {
    public static readonly DEFAULT_LANGUAGE_TAG = 'fr';
    public static readonly DEFAULT_PROCESSING_TIMING = 'asap';


    public constructor(data: TherapistInput = {}) {
        super();
        this.biocode = [];
        this.biocodeModelVersion = '';
        this.defaultLanguageTag = Therapist.DEFAULT_LANGUAGE_TAG;
        this.email = '';
        this.farVector = [];
        this.isNotifyWhenReady = false;
        this.isSummaryPrepared = true;
        this.name = null;
        this.processingTiming = Therapist.DEFAULT_PROCESSING_TIMING;
        this.qualification = null;
        this.therapyMethod = null;
        this.uuid = uuidv4();
        this.yearsOfExperience = null;
        Object.assign(this, data);
    }

    public getBiocode(): number[] {
        return this.biocode;
    }

    public getBiocodeModelVersion(): string {
        return this.biocodeModelVersion;
    }

    /** The far-distance enrollment capture (~2 m, cabinet conditions); empty
     * when the therapist enrolled with a single close capture only. */
    public getFarVector(): number[] {
        return this.farVector;
    }

    public getEmail(): string {
        return this.email;
    }

    public getDefaultLanguageTag(): string {
        return this.defaultLanguageTag;
    }

    public getProcessingTiming(): string {
        return this.processingTiming;
    }

    // ast-grep-ignore: boolean-method-prefix — MikroORM persists the isSummaryPrepared column; the getter cannot share its name
    public getIsSummaryPrepared(): boolean {
        return this.isSummaryPrepared;
    }

    // ast-grep-ignore: boolean-method-prefix — MikroORM persists the isNotifyWhenReady column; the getter cannot share its name
    public getIsNotifyWhenReady(): boolean {
        return this.isNotifyWhenReady;
    }

    public getName(): string | null {
        return this.name ?? null;
    }

    public getQualification(): string | null {
        return this.qualification ?? null;
    }

    public getTherapyMethod(): string | null {
        return this.therapyMethod ?? null;
    }

    public getUuid(): string {
        return this.uuid;
    }

    public getYearsOfExperience(): number | null {
        return this.yearsOfExperience ?? null;
    }

    public setBiocode(value: number[]): void {
        this.biocode = value;
    }

    public setBiocodeModelVersion(value: string): void {
        this.biocodeModelVersion = value;
    }

    public setFarVector(value: number[]): void {
        this.farVector = value;
    }

    public setEmail(value: string): void {
        this.email = value;
    }

    public setDefaultLanguageTag(value: string): void {
        this.defaultLanguageTag = value;
    }

    public setProcessingTiming(value: string): void {
        this.processingTiming = value;
    }

    public setSummaryPrepared(value: boolean): void {
        this.isSummaryPrepared = value;
    }

    public setNotifyWhenReady(value: boolean): void {
        this.isNotifyWhenReady = value;
    }

    public setName(value: string | null): void {
        this.name = value;
    }

    public setQualification(value: string | null): void {
        this.qualification = value;
    }

    public setTherapyMethod(value: string | null): void {
        this.therapyMethod = value;
    }

    public setUuid(value: string): void {
        this.uuid = value;
    }

    public setYearsOfExperience(value: number | null): void {
        this.yearsOfExperience = value;
    }
}

Schema.setClass(Therapist);
