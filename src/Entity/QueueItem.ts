import { defineEntity, p } from '@mikro-orm/core';
import type { Dayjs } from 'dayjs';
import dayjs from 'dayjs';
import { v4 as uuidv4 } from 'uuid';
import { DayjsType } from '@/Database/DayjsType';
import { QueueItemRepository } from '@/Repository/QueueItemRepository';
import { Encounter } from './Encounter';
import { CursorUnit } from './Value/CursorUnit';
import { ExecutionMode } from './Value/ExecutionMode';
import { PipelineStage } from './Value/PipelineStage';
import { QueueItemStatus } from './Value/QueueItemStatus';
import { StepKey } from './Value/StepKey';

/**
 * QueueItem entity: the processing state of one pipeline step for an Encounter
 * (one item per encounter+step, unique index). Tracks the step, the execution
 * mode and the resume cursor (processingOffset in cursorUnit) so a killed run
 * resumes where it stopped. Created by StepQueue, reserved and checkpointed
 * by PipelineWorker.
 */
const Schema = defineEntity({
    name: 'QueueItem',
    tableName: 'queue_items',
    repository: () => QueueItemRepository,
    properties: {
        uuid: p
            .uuid()
            .length(36)
            .primary()
            .onCreate(() => uuidv4()),
        createdAt: p.type(DayjsType).onCreate(() => dayjs.utc()),
        encounterId: p.manyToOne(Encounter).deleteRule('cascade').mapToPk(),
        encryptedAudioPath: p.text().default(''),
        errorMessage: p.text().default(''),
        maxRetries: p.integer().default(3),
        metadata: p.json<Record<string, unknown>>().onCreate(() => ({})),
        /** Deprecated: the pre-step-pipeline pipeline stage. Kept so old databases
            migrate without a rebuild — nothing new may write it, the step key and
            its cursor replaced it (docs/plan-pipeline-live-differe.md § 6). */
        pipelineStage: p.enum(() => PipelineStage).default(PipelineStage.Waiting),
        /** The pipeline step this item runs (docs/plan-pipeline-live-differe.md § 6). Stored
            as plain text on purpose: p.enum would emit a CHECK constraint that freezes the
            key list into the table, and a new step must never require a table rebuild. */
        step: p.string().default(StepKey.Vad),
        /** Job of processingOffset: ms of stream, segment index or clip index. Plain text,
            same freeze-free rule as step. */
        cursorUnit: p.string().default(CursorUnit.Ms),
        /** Version of the model that produced the persisted output (invalidation key). */
        modelVersion: p.string().default(''),
        /** When a step may run. Plain text, same freeze-free rule as step. */
        executionMode: p.string().default(ExecutionMode.Background),
        priority: p.integer().default(1),
        processingOffset: p.integer().default(0),
        progressPercent: p.integer().default(0),
        nbRetries: p.integer().default(0),
        status: p.enum(() => QueueItemStatus).default(QueueItemStatus.Pending),
        updatedAt: p
            .type(DayjsType)
            .onCreate(() => dayjs.utc())
            .onUpdate(() => dayjs.utc()),
    },
    uniques: [{ properties: ['encounterId', 'step'] }],
});

type QueueItemInput = Pick<QueueItem, 'encounterId'> &
    Partial<
        Pick<
            QueueItem,
            | 'uuid'
            | 'createdAt'
            | 'updatedAt'
            | 'encryptedAudioPath'
            | 'errorMessage'
            | 'maxRetries'
            | 'metadata'
            | 'pipelineStage'
            | 'step'
            | 'cursorUnit'
            | 'modelVersion'
            | 'executionMode'
            | 'priority'
            | 'processingOffset'
            | 'progressPercent'
            | 'nbRetries'
            | 'status'
        >
    >;

export class QueueItem extends Schema.class {
    public static readonly DEFAULT_MAX_RETRIES = 3;
    public static readonly DEFAULT_PRIORITY = 1;


    public constructor(data: QueueItemInput) {
        super();
        this.createdAt = dayjs.utc();
        this.cursorUnit = CursorUnit.Ms;
        this.encryptedAudioPath = '';
        this.errorMessage = '';
        this.executionMode = ExecutionMode.Background;
        this.maxRetries = QueueItem.DEFAULT_MAX_RETRIES;
        this.metadata = {};
        this.modelVersion = '';
        this.nbRetries = 0;
        this.pipelineStage = PipelineStage.Waiting;
        this.priority = QueueItem.DEFAULT_PRIORITY;
        this.processingOffset = 0;
        this.progressPercent = 0;
        this.status = QueueItemStatus.Pending;
        this.step = StepKey.Vad;
        this.updatedAt = dayjs.utc();
        this.uuid = uuidv4();
        Object.assign(this, data);
    }

    public get isProcessable(): boolean {
        if (this.status === QueueItemStatus.Pending) {
            return true;
        }
        if (this.status === QueueItemStatus.Failed && this.nbRetries < this.maxRetries) {
            return true;
        }
        return false;
    }

    public getCreatedAt(): Dayjs {
        return this.createdAt;
    }

    public getEncounterId(): string {
        return this.encounterId;
    }

    public getEncryptedAudioPath(): string {
        return this.encryptedAudioPath;
    }

    public getErrorMessage(): string {
        return this.errorMessage;
    }

    public getMaxRetries(): number {
        return this.maxRetries;
    }

    public getMetadata(): Record<string, unknown> {
        return this.metadata;
    }

    /** Deprecated: the pre-pipeline stage column, kept read-only for old databases. */
    public getPipelineStage(): PipelineStage {
        return this.pipelineStage;
    }

    public getStep(): StepKey {
        return this.step as StepKey;
    }

    public getCursorUnit(): CursorUnit {
        return this.cursorUnit as CursorUnit;
    }

    public getModelVersion(): string {
        return this.modelVersion;
    }

    public getExecutionMode(): ExecutionMode {
        return this.executionMode as ExecutionMode;
    }

    public getPriority(): number {
        return this.priority;
    }

    public getProcessingOffset(): number {
        return this.processingOffset;
    }

    public getProgressPercent(): number {
        return this.progressPercent;
    }

    public getNbRetries(): number {
        return this.nbRetries;
    }

    public getStatus(): QueueItemStatus {
        return this.status;
    }

    public getUpdatedAt(): Dayjs {
        return this.updatedAt;
    }

    public getUuid(): string {
        return this.uuid;
    }

    public setCreatedAt(value: Dayjs): void {
        this.createdAt = value;
    }

    public setEncounterId(value: string): void {
        this.encounterId = value;
    }

    public setEncryptedAudioPath(value: string): void {
        this.encryptedAudioPath = value;
    }

    public setErrorMessage(value: string): void {
        this.errorMessage = value;
    }

    public setMaxRetries(value: number): void {
        this.maxRetries = value;
    }

    public setMetadata(value: Record<string, unknown>): void {
        this.metadata = value;
    }

    /** Deprecated: the pre-pipeline stage column, nothing new may write it. */
    public setPipelineStage(value: PipelineStage): void {
        this.pipelineStage = value;
    }

    public setStep(value: StepKey): void {
        this.step = value;
    }

    public setCursorUnit(value: CursorUnit): void {
        this.cursorUnit = value;
    }

    public setModelVersion(value: string): void {
        this.modelVersion = value;
    }

    public setExecutionMode(value: ExecutionMode): void {
        this.executionMode = value;
    }

    public setPriority(value: number): void {
        this.priority = value;
    }

    public setProcessingOffset(value: number): void {
        this.processingOffset = value;
    }

    public setProgressPercent(value: number): void {
        this.progressPercent = value;
    }

    public setNbRetries(value: number): void {
        this.nbRetries = value;
    }

    public setStatus(value: QueueItemStatus): void {
        this.status = value;
    }

    public setUpdatedAt(value: Dayjs): void {
        this.updatedAt = value;
    }

    public setUuid(value: string): void {
        this.uuid = value;
    }

    /** The worker reserves the item: Running, with the stale error cleared. */
    public reserve(): void {
        this.setStatus(QueueItemStatus.Running);
        this.setErrorMessage('');
    }

    /** The reserved job did not run (waiting or refused): back to Pending so
     * the next pick can reserve it again - a reserved-but-not-run item would sit
     * invisible until the orphan reset. */
    public release(): void {
        this.setStatus(QueueItemStatus.Pending);
    }

    /** The finished job: the cursor advances and the step either completes or
     * stays Pending for its next job. */
    public checkpoint(newCursor: number, modelVersion: string, isComplete: boolean): void {
        this.setProcessingOffset(newCursor);
        this.setModelVersion(modelVersion);
        this.setStatus(isComplete ? QueueItemStatus.Completed : QueueItemStatus.Pending);
    }

    /** One failed attempt: Failed with the message and one consumed retry. */
    public markAsFailed(message: string): void {
        this.setStatus(QueueItemStatus.Failed);
        this.setErrorMessage(message);
        this.setNbRetries(this.getNbRetries() + 1);
    }

    public static createForStep(
        encounterId: string,
        encryptedAudioPath: string,
        step: StepKey,
        cursorUnit: CursorUnit,
        executionMode: ExecutionMode,
    ): QueueItem {
        return new QueueItem({
            encounterId,
            encryptedAudioPath,
            step,
            cursorUnit,
            executionMode,
        });
    }
}

Schema.setClass(QueueItem);
