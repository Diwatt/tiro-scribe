/**
 * Therapist entity: pure domain object (schema + data).
 * Creation, unlock and recovery are in TherapistAccount.
 */

import { defineEntity, p } from '@mikro-orm/core';
import { v4 as uuidv4 } from 'uuid';
import { TherapistRepository } from '@/Repository/TherapistRepository';

const TherapistSchema = defineEntity({
    name: 'Therapist',
    tableName: 'therapists',
    repository: () => TherapistRepository,
    properties: {
        biocode: p.json<number[]>().onCreate(() => []),
        /** SQL default required: the additive ALTER TABLE must survive the rows already stored. */
        farVector: p.json<number[]>().default('[]').onCreate(() => []),
        email: p.string().default(''),
        encryptedMasterKeyPrimary: p.text().default(''),
        encryptedMasterKeyRecovery: p.text().default(''),
        /** Working language of the sessions; the encounter language is prefilled from it. */
        defaultLanguageTag: p.string().default('fr'),
        /** When the queue may run: 'asap', 'charging' or 'night'. New phones transcribe dosed, like before. */
        processingTiming: p.string().default('asap'),
        /** The pipeline prepares the clinical summary automatically; off means on demand from the encounter. */
        isSummaryPrepared: p.boolean().default(true),
        /** A notification fires when the queue finishes an encounter; delivery needs a notifier that does not exist yet. */
        isNotifyWhenReady: p.boolean().default(false),
        biometricKeyAlias: p.string().length(36).nullable(),
        masterKeyCheckHash: p.text().default(''),
        name: p.string().nullable(),
        passwordHash: p.text().default(''),
        qualification: p.string().nullable(),
        recoveryCodeHash: p.text().default(''),
        therapyMethod: p.string().nullable(),
        uuid: p.uuid().length(36).primary().onCreate(() => uuidv4()),
        yearsOfExperience: p.integer().nullable(),
    },
});

export class Therapist extends TherapistSchema.class {
    public static readonly DEFAULT_LANGUAGE_TAG = 'fr';
    public static readonly DEFAULT_PROCESSING_TIMING = 'asap';

    public constructor(data: Partial<Therapist> = {}) {
        super();
        this.uuid = data.uuid ?? uuidv4();
        this.biocode = data.biocode ?? [];
        this.farVector = data.farVector ?? [];
        this.email = data.email ?? '';
        this.encryptedMasterKeyPrimary = data.encryptedMasterKeyPrimary ?? '';
        this.encryptedMasterKeyRecovery = data.encryptedMasterKeyRecovery ?? '';
        this.defaultLanguageTag = data.defaultLanguageTag ?? Therapist.DEFAULT_LANGUAGE_TAG;
        this.processingTiming = data.processingTiming ?? Therapist.DEFAULT_PROCESSING_TIMING;
        this.isSummaryPrepared = data.isSummaryPrepared ?? true;
        this.isNotifyWhenReady = data.isNotifyWhenReady ?? false;
        this.biometricKeyAlias = data.biometricKeyAlias ?? null;
        this.masterKeyCheckHash = data.masterKeyCheckHash ?? '';
        this.name = data.name ?? null;
        this.passwordHash = data.passwordHash ?? '';
        this.qualification = data.qualification ?? null;
        this.recoveryCodeHash = data.recoveryCodeHash ?? '';
        this.therapyMethod = data.therapyMethod ?? null;
        this.yearsOfExperience = data.yearsOfExperience ?? null;
    }

    public getBiocode(): number[] {
        return this.biocode;
    }

    /** The far-distance enrollment capture (~2 m, cabinet conditions); empty
     * when the therapist enrolled with a single close capture only. */
    public getFarVector(): number[] {
        return this.farVector;
    }

    public getEmail(): string {
        return this.email;
    }

    public getEncryptedMasterKeyPrimary(): string {
        return this.encryptedMasterKeyPrimary;
    }

    public getEncryptedMasterKeyRecovery(): string {
        return this.encryptedMasterKeyRecovery;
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

    public getBiometricKeyAlias(): string | null {
        return this.biometricKeyAlias ?? null;
    }

    public getMasterKeyCheckHash(): string {
        return this.masterKeyCheckHash;
    }

    public getName(): string | null {
        return this.name ?? null;
    }

    public getPasswordHash(): string {
        return this.passwordHash;
    }

    public getQualification(): string | null {
        return this.qualification ?? null;
    }

    public getRecoveryCodeHash(): string {
        return this.recoveryCodeHash;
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

    public isValidPassword(hash: string): boolean {
        return this.passwordHash === hash;
    }

    public setBiocode(value: number[]): void {
        this.biocode = value;
    }

    public setFarVector(value: number[]): void {
        this.farVector = value;
    }

    public setEmail(value: string): void {
        this.email = value;
    }

    public setEncryptedMasterKeyPrimary(value: string): void {
        this.encryptedMasterKeyPrimary = value;
    }

    public setEncryptedMasterKeyRecovery(value: string): void {
        this.encryptedMasterKeyRecovery = value;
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

    public setBiometricKeyAlias(value: string | null): void {
        this.biometricKeyAlias = value;
    }

    public setMasterKeyCheckHash(value: string): void {
        this.masterKeyCheckHash = value;
    }

    public setName(value: string | null): void {
        this.name = value;
    }

    public setPasswordHash(value: string): void {
        this.passwordHash = value;
    }

    public setQualification(value: string | null): void {
        this.qualification = value;
    }

    public setRecoveryCodeHash(value: string): void {
        this.recoveryCodeHash = value;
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

TherapistSchema.setClass(Therapist);
