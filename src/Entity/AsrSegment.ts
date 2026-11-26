/**
 * AsrSegment - one planned ASR segment of the plan step: the [startMs, endMs)
 * stream slice one inference call consumes. Segments are emitted incrementally
 * while the vad card grows and are never rewritten afterwards (the prerequisite
 * of the live lot (e)); the unique (encounter, segmentIndex) index is the
 * replan idempotence key. Only in SQLCipher, keyed by encounter.
 */

import { defineEntity, p } from '@mikro-orm/core';
import type { Dayjs } from 'dayjs';
import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import { v4 as uuidv4 } from 'uuid';
import { DayjsType } from '@/Database/DayjsType';
import { AsrSegmentRepository } from '@/Repository/AsrSegmentRepository';
import { Encounter } from './Encounter';

dayjs.extend(utc);

const AsrSegmentSchema = defineEntity({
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

export class AsrSegment extends AsrSegmentSchema.class {
    public constructor(data: Partial<AsrSegment> = {}) {
        super();
        this.uuid = data.uuid ?? uuidv4();
        this.createdAt = data.createdAt ?? dayjs.utc();
        this.encounterId = data.encounterId ?? '';
        this.segmentIndex = data.segmentIndex ?? 0;
        this.startMs = data.startMs ?? 0;
        this.endMs = data.endMs ?? 0;
        this.updatedAt = data.updatedAt ?? dayjs.utc();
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

AsrSegmentSchema.setClass(AsrSegment);
