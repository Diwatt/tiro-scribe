import { defineEntity, p } from '@mikro-orm/core';
import { v4 as uuidv4 } from 'uuid';
import { TranscriptChunkRepository } from '@/Repository/TranscriptChunkRepository';
import { Encounter } from './Encounter';
import { Float32VectorCodec } from './Value/Float32VectorCodec';

/**
 * TranscriptChunk - one speaker-bounded transcript passage with its L2-normalized
 * float32 embedding (little-endian BLOB) and model identity (docs/EMBEDDINGS.md
 * § 5). Cascade delete with the encounter; unique key (encounterId,
 * speechTurnStartIndex, startMs) makes re-indexing idempotent even when one
 * long turn splits into several chunks.
 */
const Schema = defineEntity({
    name: 'TranscriptChunk',
    tableName: 'transcript_chunks',
    repository: () => TranscriptChunkRepository,
    properties: {
        uuid: p
            .uuid()
            .length(36)
            .primary()
            .onCreate(() => uuidv4()),
        encounterId: p.manyToOne(Encounter).deleteRule('cascade').mapToPk(),
        speakerLabel: p.string().length(16),
        text: p.text(),
        startMs: p.integer(),
        endMs: p.integer(),
        speechTurnStartIndex: p.integer(),
        speechTurnEndIndex: p.integer(),
        /** float32 little-endian, L2-normalized — dot = cosine. */
        embedding: p.type('uint8array'),
        dimension: p.integer(),
        modelName: p.string().length(64),
        modelVersion: p.string().length(16),
    },
    indexes: [{ properties: ['encounterId'] }],
    uniques: [{ properties: ['encounterId', 'speechTurnStartIndex', 'startMs'] }],
});

type TranscriptChunkInput = Pick<
    TranscriptChunk,
    | 'encounterId'
    | 'speakerLabel'
    | 'text'
    | 'startMs'
    | 'endMs'
    | 'speechTurnStartIndex'
    | 'speechTurnEndIndex'
    | 'embedding'
    | 'dimension'
    | 'modelName'
    | 'modelVersion'
> &
    Partial<Pick<TranscriptChunk, 'uuid'>>;

export class TranscriptChunk extends Schema.class {
    public constructor(data: TranscriptChunkInput) {
        super();
        this.uuid = uuidv4();
        Object.assign(this, data);
    }

    public getDimension(): number {
        return this.dimension;
    }

    public getEmbedding(): Float32Array {
        return Float32VectorCodec.decode(this.embedding);
    }

    public getEmbeddingBlob(): Uint8Array {
        return this.embedding;
    }

    public getEncounterId(): string {
        return this.encounterId;
    }

    public getEndMs(): number {
        return this.endMs;
    }

    public getModelName(): string {
        return this.modelName;
    }

    public getModelVersion(): string {
        return this.modelVersion;
    }

    public getSpeakerLabel(): string {
        return this.speakerLabel;
    }

    public getSpeechTurnEndIndex(): number {
        return this.speechTurnEndIndex;
    }

    public getSpeechTurnStartIndex(): number {
        return this.speechTurnStartIndex;
    }

    public getStartMs(): number {
        return this.startMs;
    }

    public getText(): string {
        return this.text;
    }

    public getUuid(): string {
        return this.uuid;
    }
}

Schema.setClass(TranscriptChunk);
