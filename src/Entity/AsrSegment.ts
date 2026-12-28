import { defineEntity, p } from '@mikro-orm/core';
import type { Dayjs } from 'dayjs';
import dayjs from 'dayjs';
import { v4 as uuidv4 } from 'uuid';
import { DayjsType } from '@/Database/DayjsType';
import { AsrSegmentRepository } from '@/Repository/AsrSegmentRepository';
import { Encounter } from './Encounter';

/**
 * AsrSegment - one planned ASR segment of the plan step: the [startMs, endMs)
 * stream slice one inference call consumes. Segments are emitted incrementally
 * while the vad card grows and are never rewritten afterwards (the prerequisite
 * of the live lot (e)); the unique (encounter, segmentIndex) index is the
 * replan idempotence key. Only in SQLCipher, keyed by encounter.
 */
const Schema = defineEntity({
    name: 'AsrSegment',
    tableName: 'asr_segments',
    repository: () => AsrSegmentRepository,
    properties: {
        uuid: p
            .uuid()
            .length(36)
            .primary()
            .onCreate(() => uuidv4()),
        createdAt: p.type(DayjsType).onCreate(() => dayjs.utc()),
        encounterId: p.manyToOne(Encounter).deleteRule('cascade').mapToPk(),
        /** Zero-based, contiguous per encounter — the asr step's cursor unit. */
        segmentIndex: p.integer(),
        startMs: p.integer(),
        endMs: p.integer(),
        updatedAt: p
            .type(DayjsType)
            .onCreate(() => dayjs.utc())
            .onUpdate(() => dayjs.utc()),
    },
    uniques: [{ properties: ['encounterId', 'segmentIndex'] }],
});

type AsrSegmentInput = Pick<AsrSegment, 'encounterId' | 'segmentIndex' | 'startMs' | 'endMs'> &
    Partial<Pick<AsrSegment, 'uuid' | 'createdAt' | 'updatedAt'>>;

export class AsrSegment extends Schema.class {
    public constructor(data: AsrSegmentInput) {
        super();
        this.createdAt = dayjs.utc();
        this.updatedAt = dayjs.utc();
        this.uuid = uuidv4();
        Object.assign(this, data);
    }

    public static create(encounterId: string, segmentIndex: number, startMs: number, endMs: number): AsrSegment {
        return new AsrSegment({ encounterId, segmentIndex, startMs, endMs });
    }

    public getCreatedAt(): Dayjs {
        return this.createdAt;
    }

    public getEncounterId(): string {
        return this.encounterId;
    }

    public getEndMs(): number {
        return this.endMs;
    }

    public getStartMs(): number {
        return this.startMs;
    }

    public getUpdatedAt(): Dayjs {
        return this.updatedAt;
    }

    public getUuid(): string {
        return this.uuid;
    }

    public getSegmentIndex(): number {
        return this.segmentIndex;
    }
}

Schema.setClass(AsrSegment);
