/**
 * SpokenPhrase - one closed spoken run of the vad step's phrase map, in
 * milliseconds of the absolute stream clock (docs/plan-pipeline-live-differe.md
 * § 1). The bounds are the exact [startMs, endMs) slice the cutting stack
 * closes, so the asr step can re-cut the same audio by sequential read.
 * Written by range replacement ([from, to) deleted then inserted in one
 * transaction) — never upserted per row, so a shifted range never leaves stale
 * lines behind. Only in SQLCipher, keyed by encounter.
 */

import { defineEntity, p } from '@mikro-orm/core';
import type { Dayjs } from 'dayjs';
import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import { v4 as uuidv4 } from 'uuid';
import { DayjsType } from '@/Database/DayjsType';
import { SpokenPhraseRepository } from '@/Repository/SpokenPhraseRepository';
import { Encounter } from './Encounter';

dayjs.extend(utc);

const SpokenPhraseSchema = defineEntity({
    name: 'SpokenPhrase',
    tableName: 'spoken_phrases',
    repository: () => SpokenPhraseRepository,
    properties: {
        uuid: p
            .uuid()
            .length(36)
            .primary()
            .onCreate(() => uuidv4()),
        createdAt: p.type(DayjsType).onCreate(() => dayjs.utc()),
        encounterId: p.manyToOne(Encounter).deleteRule('cascade').mapToPk(),
        startMs: p.integer(),
        endMs: p.integer(),
        /** Version of the vad model that produced the run (invalidation key). */
        modelVersion: p.string().default(''),
        updatedAt: p
            .type(DayjsType)
            .onCreate(() => dayjs.utc())
            .onUpdate(() => dayjs.utc()),
    },
    indexes: [{ properties: ['encounterId', 'startMs'] }],
});

export class SpokenPhrase extends SpokenPhraseSchema.class {
    public constructor(data: Partial<SpokenPhrase> = {}) {
        super();
        this.uuid = data.uuid ?? uuidv4();
        this.createdAt = data.createdAt ?? dayjs.utc();
        this.encounterId = data.encounterId ?? '';
        this.startMs = data.startMs ?? 0;
        this.endMs = data.endMs ?? 0;
        this.modelVersion = data.modelVersion ?? '';
        this.updatedAt = data.updatedAt ?? dayjs.utc();
    }

    public static create(encounterId: string, startMs: number, endMs: number, modelVersion: string): SpokenPhrase {
        return new SpokenPhrase({ encounterId, startMs, endMs, modelVersion });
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

    public getModelVersion(): string {
        return this.modelVersion;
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
}

SpokenPhraseSchema.setClass(SpokenPhrase);
