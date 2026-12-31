import { defineEntity, p } from '@mikro-orm/core';
import type { Dayjs } from 'dayjs';
import dayjs from 'dayjs';
import { v4 as uuidv4 } from 'uuid';
import { DayjsType } from '@/Database/DayjsType';
import { ModelDownloadTaskRepository } from '@/Repository/ModelDownloadTaskRepository';
import { ModelDownloadTaskStatus } from './Value/ModelDownloadTaskStatus';

const Schema = defineEntity({
    name: 'ModelDownloadTask',
    tableName: 'model_download_tasks',
    repository: () => ModelDownloadTaskRepository,
    properties: {
        uuid: p
            .uuid()
            .length(36)
            .primary()
            .onCreate(() => uuidv4()),
        capability: p.string().length(64).default('').index(),
        createdAt: p
            .type(DayjsType)
            .index()
            .onCreate(() => dayjs.utc()),
        errorMessage: p.text().default(''),
        filePath: p.text().default(''),
        language: p.string().length(8).default('').index(),
        maxRetries: p.integer().default(3),
        metadata: p.json<Record<string, unknown>>().onCreate(() => ({})),
        nbRetries: p.integer().default(0),
        progressPercent: p.integer().default(0),
        status: p
            .enum(() => ModelDownloadTaskStatus)
            .default(ModelDownloadTaskStatus.Pending)
            .index(),
        updatedAt: p
            .type(DayjsType)
            .onCreate(() => dayjs.utc())
            .onUpdate(() => dayjs.utc()),
    },
});

/**
 * ModelDownloadTask entity: dedicated table for inference model download tasks.
 * No polymorphic fields; only download‑specific properties.
 */
type ModelDownloadTaskInput = Pick<ModelDownloadTask, 'capability'> &
    Partial<
        Pick<
            ModelDownloadTask,
            | 'uuid'
            | 'createdAt'
            | 'updatedAt'
            | 'errorMessage'
            | 'filePath'
            | 'language'
            | 'maxRetries'
            | 'metadata'
            | 'nbRetries'
            | 'progressPercent'
            | 'status'
        >
    >;

export class ModelDownloadTask extends Schema.class {
    public static readonly DEFAULT_MAX_RETRIES = 3;


    public constructor(data: ModelDownloadTaskInput) {
        super();
        this.createdAt = dayjs.utc();
        this.errorMessage = '';
        this.filePath = '';
        this.language = '';
        this.maxRetries = ModelDownloadTask.DEFAULT_MAX_RETRIES;
        this.metadata = {};
        this.nbRetries = 0;
        this.progressPercent = 0;
        this.status = ModelDownloadTaskStatus.Pending;
        this.updatedAt = dayjs.utc();
        this.uuid = uuidv4();
        Object.assign(this, data);
    }

    /**
     * Helper for tests and in-memory helpers: return a queue entity in the
     * completed state for the given capability. The returned object is not
     * intended to be persisted.
     */
    public static createCompleted(capability: string): ModelDownloadTask {
        return new ModelDownloadTask({
            capability,
            status: ModelDownloadTaskStatus.Completed,
            progressPercent: 100,
            maxRetries: 0,
        });
    }

    public getCapability(): string {
        return this.capability;
    }

    public getCreatedAt(): Dayjs {
        return this.createdAt;
    }

    public getErrorMessage(): string {
        return this.errorMessage;
    }

    public getFilePath(): string {
        return this.filePath;
    }

    public getLanguage(): string {
        return this.language;
    }

    public getMaxRetries(): number {
        return this.maxRetries;
    }

    public getMetadata(): Record<string, unknown> {
        return this.metadata;
    }

    public getNbRetries(): number {
        return this.nbRetries;
    }

    public getProgressPercent(): number {
        return this.progressPercent;
    }

    public getStatus(): ModelDownloadTaskStatus {
        return this.status;
    }

    public getUpdatedAt(): Dayjs {
        return this.updatedAt;
    }

    public getUuid(): string {
        return this.uuid;
    }

    public get isProcessable(): boolean {
        if (this.status === ModelDownloadTaskStatus.Pending) {
            return true;
        }
        if (this.status === ModelDownloadTaskStatus.Failed && this.nbRetries < ModelDownloadTask.DEFAULT_MAX_RETRIES) {
            return true;
        }
        return false;
    }

    public setCapability(value: string): void {
        this.capability = value;
    }

    public setCreatedAt(value: Dayjs): void {
        this.createdAt = value;
    }

    public setErrorMessage(value: string): void {
        this.errorMessage = value;
    }

    public setFilePath(value: string): void {
        this.filePath = value;
    }

    public setLanguage(value: string): void {
        this.language = value;
    }

    public setMaxRetries(value: number): void {
        this.maxRetries = value;
    }

    public setMetadata(value: Record<string, unknown>): void {
        this.metadata = value;
    }

    public setNbRetries(value: number): void {
        this.nbRetries = value;
    }

    public setProgressPercent(value: number): void {
        this.progressPercent = value;
    }

    public setStatus(value: ModelDownloadTaskStatus): void {
        this.status = value;
    }

    public setUpdatedAt(value: Dayjs): void {
        this.updatedAt = value;
    }

    public setUuid(value: string): void {
        this.uuid = value;
    }
}

Schema.setClass(ModelDownloadTask);
