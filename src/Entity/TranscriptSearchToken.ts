import { defineEntity, p } from '@mikro-orm/core';
import { v4 as uuidv4 } from 'uuid';
import { TranscriptChunk } from './TranscriptChunk';

/**
 * TranscriptSearchToken - one normalized token of a chunk with its phonetic
 * code and occurrence count, indexed for exact and phonetic lexical search.
 * Cascade delete with the chunk.
 */
const Schema = defineEntity({
    name: 'TranscriptSearchToken',
    tableName: 'transcript_search_tokens',
    properties: {
        uuid: p
            .uuid()
            .length(36)
            .primary()
            .onCreate(() => uuidv4()),
        /** Lazy builder: breaks the TranscriptChunk -> Repository -> Token -> TranscriptChunk cycle. */
        chunkId: () => p.manyToOne(TranscriptChunk).deleteRule('cascade').mapToPk(),
        encounterId: p.string().length(36).index(),
        patientId: p.string().length(36).nullable().index(),
        speakerLabel: p.string().length(16).index(),
        token: p.string().length(64).index(),
        phoneticCode: p.string().length(16).index(),
        termCount: p.integer().default(0),
    },
    indexes: [
        { properties: ['chunkId'] },
        { properties: ['patientId', 'token'] },
        { properties: ['patientId', 'phoneticCode'] },
    ],
});

type TranscriptSearchTokenInput = Pick<
    TranscriptSearchToken,
    'chunkId' | 'encounterId' | 'speakerLabel' | 'token' | 'phoneticCode'
> &
    Partial<Pick<TranscriptSearchToken, 'uuid' | 'patientId' | 'termCount'>>;

export class TranscriptSearchToken extends Schema.class {
    public constructor(data: TranscriptSearchTokenInput) {
        super();
        this.patientId = null;
        this.termCount = 0;
        this.uuid = uuidv4();
        Object.assign(this, data);
    }

    public getChunkId(): string {
        return this.chunkId;
    }

    public getEncounterId(): string {
        return this.encounterId;
    }

    public getPatientId(): string | null {
        return this.patientId ?? null;
    }

    public getPhoneticCode(): string {
        return this.phoneticCode;
    }

    public getSpeakerLabel(): string {
        return this.speakerLabel;
    }

    public getTermCount(): number {
        return this.termCount;
    }

    public getToken(): string {
        return this.token;
    }

    public getUuid(): string {
        return this.uuid;
    }
}

Schema.setClass(TranscriptSearchToken);
