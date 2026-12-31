import { defineEntity, p } from '@mikro-orm/core';
import { v4 as uuidv4 } from 'uuid';
import { Encounter } from './Encounter';
import type { SummaryBlock } from './Value/SummaryBlock';

/**
 * EncounterSummary entity: per-encounter free-text summary in two passes.
 * `blocks` holds the map output (their count is the resume cursor), `text` the
 * reduce output (the block text itself on a one-block encounter), `isComplete`
 * marks the reduce persisted. One-to-one with Encounter, cascade delete.
 */
const Schema = defineEntity({
    name: 'EncounterSummary',
    tableName: 'encounter_summaries',
    properties: {
        uuid: p
            .uuid()
            .length(36)
            .primary()
            .onCreate(() => uuidv4()),
        /** Owning 1:1 FK to the encounter, kept scalar like the other children.
            Lazy builder: the import cycle Encounter -> Repository -> EncounterSummary -> Encounter
            must not touch the Encounter class while this module is still evaluating. */
        encounterId: () => p.oneToOne(Encounter).mapToPk().deleteRule('cascade'),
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
        /** Symbolic subject-name proposals drawn from this summary; nullable so
         * the additive column sync never rebuilds the populated table. */
        pseudonymProposals: p.json<string[]>().nullable(),
    },
});

type EncounterSummaryInput = Pick<EncounterSummary, 'encounterId'> &
    Partial<
        Pick<
            EncounterSummary,
            | 'uuid'
            | 'modelName'
            | 'modelVersion'
            | 'promptVersion'
            | 'blocks'
            | 'text'
            | 'isComplete'
            | 'pseudonymProposals'
        >
    >;

export class EncounterSummary extends Schema.class {
    public constructor(data: EncounterSummaryInput) {
        super();
        this.blocks = [];
        this.isComplete = false;
        this.modelName = '';
        this.modelVersion = '';
        this.promptVersion = '';
        this.pseudonymProposals = [];
        this.text = '';
        this.uuid = uuidv4();
        Object.assign(this, data);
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

    /** The summary's paragraphs, in reading order, empty ones dropped. */
    public getParagraphs(): readonly string[] {
        return this.text
            .split(/\n\n+/)
            .map((paragraph) => paragraph.trim())
            .filter((paragraph) => paragraph !== '');
    }

    /** The subject-name proposals generated from this summary, empty when none. */
    public getPseudonymProposals(): readonly string[] {
        return this.pseudonymProposals ?? [];
    }

    public setPseudonymProposals(proposals: readonly string[]): void {
        this.pseudonymProposals = [...proposals];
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

Schema.setClass(EncounterSummary);
