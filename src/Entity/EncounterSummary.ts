import { defineEntity, p } from '@mikro-orm/core';
import { v4 as uuidv4 } from 'uuid';
import { Encounter } from './Encounter';
import type { SummaryBlock } from './SummaryBlock';

/**
 * EncounterSummary entity: per-encounter free-text summary in two passes.
 * `blocks` holds the map output (their count is the resume cursor), `text` the
 * reduce output (the block text itself on a one-block encounter), `isComplete`
 * marks the reduce persisted. One-to-one with Encounter, cascade delete.
 */
const EncounterSummarySchema = defineEntity({
    name: 'EncounterSummary',
    tableName: 'encounter_summaries',
    properties: {
        uuid: p
            .uuid()
            .length(36)
            .primary()
            .onCreate(() => uuidv4()),
        /** Owning 1:1 FK to the encounter, kept scalar like the other children. */
        encounterId: p.oneToOne(Encounter).mapToPk().deleteRule('cascade'),
        /** LLM model the summary was generated with (e.g. gemma-4-e2b). */
        modelName: p.string().length(64).default(''),
        /** LLM model version (e.g. 8da4w). */
        modelVersion: p.string().length(16).default(''),
        /** Prompt contract version: bumping it is what invalidates a summary. */
        promptVersion: p.string().length(16).default(''),
        /** The map output, one block per summary call, in reading order. */
        blocks: p.json<SummaryBlock[]>().onCreate(() => []),
        /** The reduce output: the free-text summary of the whole encounter. */
        text: p.string().default(''),
        /** True once the reduce is persisted: the summary is then readable. */
        isComplete: p.boolean().default(false),
    },
});

export class EncounterSummary extends EncounterSummarySchema.class {
    public constructor(data: Partial<EncounterSummary> = {}) {
        super();
        this.uuid = data.uuid ?? uuidv4();
        this.encounterId = data.encounterId ?? '';
        this.modelName = data.modelName ?? '';
        this.modelVersion = data.modelVersion ?? '';
        this.promptVersion = data.promptVersion ?? '';
        this.blocks = data.blocks ?? [];
        this.text = data.text ?? '';
        this.isComplete = data.isComplete ?? false;
    }

    public getBlocks(): SummaryBlock[] {
        return this.blocks;
    }

    /** How far the summary is persisted, in blocks: the reduce completes the
     * cursor once past the last block. */
    public getCursor(): number {
        return this.blocks.length + (this.isComplete ? 1 : 0);
    }

    public getEncounterId(): string {
        return this.encounterId;
    }

    public getModelName(): string {
        return this.modelName;
    }

    public getModelVersion(): string {
        return this.modelVersion;
    }

    public getPromptVersion(): string {
        return this.promptVersion;
    }

    public getText(): string {
        return this.text;
    }

    public getUuid(): string {
        return this.uuid;
    }

    public isSummarized(): boolean {
        return this.isComplete;
    }

    public markComplete(text: string): void {
        this.text = text;
        this.isComplete = true;
    }

    public setBlock(block: SummaryBlock): void {
        const rest = this.blocks.filter((candidate) => candidate.index !== block.index);
        this.blocks = [...rest, block].sort((first, second) => first.index - second.index);
    }

    public setEncounterId(value: string): void {
        this.encounterId = value;
    }

    public setModelIdentity(modelName: string, modelVersion: string, promptVersion: string): void {
        this.modelName = modelName;
        this.modelVersion = modelVersion;
        this.promptVersion = promptVersion;
    }

    public setText(value: string): void {
        this.text = value;
    }

    public setUuid(value: string): void {
        this.uuid = value;
    }
}

EncounterSummarySchema.setClass(EncounterSummary);
