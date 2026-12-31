import { defineEntity, p } from '@mikro-orm/core';
import type { Dayjs } from 'dayjs';
import dayjs from 'dayjs';
import { v4 as uuidv4 } from 'uuid';
import { DayjsType } from '@/Database/DayjsType';
import { EncounterRepository } from '@/Repository/EncounterRepository';
import { Patient } from './Patient';
import { Therapist } from './Therapist';
import type { Transcription } from './Transcription';
import { EncounterStatus } from './Value/EncounterStatus';
import { RecoveryStatus } from './Value/RecoveryStatus';

/**
 * Encounter entity: metadata only. Transcript and prosody live in Transcription / TurnProsodyRecord.
 * The attached patient lives in Patient entity (patientId, set by the diarization matching):
 * biocode identity shared across sessions. No names.
 * isIncognito (Bunker): when true, transcript is stored encrypted on the server.
 */
const Schema = defineEntity({
    name: 'Encounter',
    tableName: 'encounters',
    repository: () => EncounterRepository,
    properties: {
        uuid: p
            .uuid()
            .length(36)
            .primary()
            .onCreate(() => uuidv4()),
        /** UTC, stored as ISO string; use dayjs in UTC mode. */
        createdAt: p
            .type(DayjsType)
            .index()
            .onCreate(() => dayjs.utc()),
        /** File paths to encrypted audio chunks. */
        encryptedAudioPaths: p.json<string[]>().onCreate(() => []),
        /** Incognito (Bunker): when true, transcript is stored encrypted on the server. */
        isIncognito: p.boolean().default(false).index(),
        /** Imposed transcript language (BCP-47-ish tag); prefilled from the therapist default. */
        languageTag: p.string().default('fr'),
        /** How far the live vad pass covered the recording during the capture (ms);
            the vad queue item seeds from it and the offline pass replays only the rest.
            Strictly nullable on purpose: a plain ADD COLUMN never rebuilds the populated
            table (the M0 trap of 24/11), the applicative zero lives in the getter. */
        liveVadCoveredMs: p.integer().nullable(),
        /** The patient the diarization attached this encounter to (null while no biocode matched or was extracted). */
        patientId: p.manyToOne(Patient).nullable().deleteRule('set null').mapToPk(),
        /** The single closest subject proposed in the new-voice confirmation card; null when none. */
        suggestedPatientId: p.string().length(36).nullable(),
        /** How the capture ended when the boot recovery took a crash-cut session over (null = clean stop). */
        recoveryStatus: p.enum(() => RecoveryStatus).nullable(),
        status: p
            .enum(() => EncounterStatus)
            .default(EncounterStatus.Recording)
            .index(),
        /** UTC when this encounter was synced to cloud (null = not synced). */
        syncedAt: p.type(DayjsType).nullable(),
        /** References Therapist (UUID). Real column for REFERENCES constraint. */
        therapistId: p.manyToOne(Therapist).deleteRule('restrict').mapToPk(),
        /** Duration in milliseconds (whole number). */
        totalDuration: p.integer().default(0),
        /** UTC, stored as ISO string; use dayjs in UTC mode. */
        updatedAt: p
            .type(DayjsType)
            .index()
            .onCreate(() => dayjs.utc())
            .onUpdate(() => dayjs.utc()),
    },
});

type EncounterInput = Pick<Encounter, 'therapistId'> &
    Partial<
        Pick<
            Encounter,
            | 'uuid'
            | 'createdAt'
            | 'updatedAt'
            | 'encryptedAudioPaths'
            | 'isIncognito'
            | 'languageTag'
            | 'liveVadCoveredMs'
            | 'patientId'
            | 'recoveryStatus'
            | 'status'
            | 'suggestedPatientId'
            | 'syncedAt'
            | 'totalDuration'
        >
    >;

export class Encounter extends Schema.class {
    /** Language of the existing rows when the column was added: every therapist on file was 'fr'. */
    public static readonly DEFAULT_LANGUAGE_TAG = 'fr';
    /** The session id prefix the recorder names the encrypted files after: the
     * boot sweep lists the `<prefix>*.dat` recordings with it. */
    public static readonly SESSION_PREFIX = 'encounter';


    public constructor(data: EncounterInput) {
        super();
        this.createdAt = dayjs.utc();
        this.encryptedAudioPaths = [];
        this.isIncognito = false;
        this.languageTag = Encounter.DEFAULT_LANGUAGE_TAG;
        this.liveVadCoveredMs = 0;
        this.patientId = null;
        this.recoveryStatus = null;
        this.status = EncounterStatus.Recording;
        this.suggestedPatientId = null;
        this.syncedAt = null;
        this.totalDuration = 0;
        this.updatedAt = dayjs.utc();
        this.uuid = uuidv4();
        Object.assign(this, data);
    }

    public addEncryptedAudioPath(path: string): void {
        this.encryptedAudioPaths = [...this.encryptedAudioPaths, path];
    }

    /**
     * Returns the session ID for SecureRecorder.
     * Format: encounter-{uuid}
     */
    public getSessionId(): string {
        return `${Encounter.SESSION_PREFIX}-${this.uuid}`;
    }

    /** Add an encrypted audio path and optionally update total duration. */
    public addEncryptedAudioPathWithDuration(path: string, durationMs: number): void {
        this.addEncryptedAudioPath(path);
        this.totalDuration = this.totalDuration + durationMs;
    }

    /** Attaches the transcription to this encounter: the aggregate owns its child, so the
        caller never writes the FK by hand. */
    public addTranscription(transcription: Transcription): void {
        transcription.setEncounterId(this.uuid);
    }

    public getCreatedAt(): Dayjs {
        return this.createdAt;
    }

    public getEncryptedAudioPaths(): string[] {
        return this.encryptedAudioPaths;
    }

    // ast-grep-ignore: boolean-method-prefix — MikroORM persists the isIncognito column; the getter cannot share its name
    public getIsIncognito(): boolean {
        return this.isIncognito;
    }

    public getLanguageTag(): string {
        return this.languageTag;
    }

    public getLiveVadCoveredMs(): number {
        return this.liveVadCoveredMs ?? 0;
    }

    public getPatientId(): string | null {
        return this.patientId ?? null;
    }

    public getRecoveryStatus(): RecoveryStatus | null {
        return this.recoveryStatus ?? null;
    }

    public getStatus(): EncounterStatus {
        return this.status;
    }

    public getSuggestedPatientId(): string | null {
        return this.suggestedPatientId ?? null;
    }

    public getSyncedAt(): Dayjs | null {
        return this.syncedAt ?? null;
    }

    public getTherapistId(): string {
        return this.therapistId;
    }

    public getTotalDuration(): number {
        return this.totalDuration;
    }

    public getUpdatedAt(): Dayjs {
        return this.updatedAt;
    }

    public getUuid(): string {
        return this.uuid;
    }

    public removeEncryptedAudioPath(path: string): void {
        this.encryptedAudioPaths = this.encryptedAudioPaths.filter((p) => p !== path);
    }

    public setCreatedAt(value: Dayjs): void {
        this.createdAt = value;
    }

    public setEncryptedAudioPaths(value: string[]): void {
        this.encryptedAudioPaths = value;
    }

    public setIsIncognito(value: boolean): void {
        this.isIncognito = value;
    }

    public setLanguageTag(value: string): void {
        this.languageTag = value;
    }

    public setLiveVadCoveredMs(value: number): void {
        this.liveVadCoveredMs = value;
    }

    public setPatientId(value: string | null): void {
        this.patientId = value;
    }

    public setRecoveryStatus(value: RecoveryStatus | null): void {
        this.recoveryStatus = value;
    }

    public setStatus(value: EncounterStatus): void {
        this.status = value;
    }

    public setSuggestedPatientId(value: string | null): void {
        this.suggestedPatientId = value;
    }

    public setSyncedAt(value: Dayjs | null): void {
        this.syncedAt = value;
    }

    public setTherapistId(value: string): void {
        this.therapistId = value;
    }

    public setTotalDuration(value: number): void {
        this.totalDuration = value;
    }

    public setUpdatedAt(value: Dayjs): void {
        this.updatedAt = value;
    }

    public setUuid(value: string): void {
        this.uuid = value;
    }

    public static create(therapistId: string, isIncognito = false): Encounter {
        return new Encounter({
            therapistId,
            isIncognito,
        });
    }
}

Schema.setClass(Encounter);
