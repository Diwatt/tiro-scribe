/**
 * SpeechTrackStatement - one finalized statement of one native speech track,
 * persisted while the capture runs (docs/LIVE_PIPELINE.md § 5). One row per
 * statement: the track survives a crash and a Whisper re-transcription. Bounds
 * are the engine's clock; `originMs` anchors it and the reader adds it back.
 */

import { defineEntity, p } from '@mikro-orm/core';
import type { Dayjs } from 'dayjs';
import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import type { SpeechStatement, SpeechWord } from 'on-device-speech';
import { v4 as uuidv4 } from 'uuid';
import { DayjsType } from '@/Database/DayjsType';
import { SpeechTrackStatementRepository } from '@/Repository/SpeechTrackStatementRepository';
import { Encounter } from './Encounter';

dayjs.extend(utc);

const SpeechTrackStatementSchema = defineEntity({
    name: 'SpeechTrackStatement',
    tableName: 'speech_track_statements',
    repository: () => SpeechTrackStatementRepository,
    properties: {
        uuid: p
            .uuid()
            .length(36)
            .primary()
            .onCreate(() => uuidv4()),
        createdAt: p.type(DayjsType).onCreate(() => dayjs.utc()),
        encounterId: p.manyToOne(Encounter).deleteRule('cascade').mapToPk(),
        /** Engine identity: the fusion track this statement rebuilds (`speech-transcriber`, `soda`). */
        sourceId: p.string().length(64),
        /** What the engine published on this device, as its TrackMode wire tag. */
        mode: p.string().length(16),
        /** Position of the engine's zero in the absolute session timeline (ms). */
        originMs: p.integer(),
        startMs: p.integer(),
        endMs: p.integer(),
        text: p.text(),
        words: p.json<SpeechWord[]>().onCreate(() => []),
        updatedAt: p
            .type(DayjsType)
            .onCreate(() => dayjs.utc())
            .onUpdate(() => dayjs.utc()),
    },
    indexes: [{ properties: ['encounterId', 'sourceId', 'startMs'] }],
});

export class SpeechTrackStatement extends SpeechTrackStatementSchema.class {
    public constructor(data: Partial<SpeechTrackStatement> = {}) {
        super();
        this.uuid = data.uuid ?? uuidv4();
        this.createdAt = data.createdAt ?? dayjs.utc();
        this.encounterId = data.encounterId ?? '';
        this.sourceId = data.sourceId ?? '';
        this.mode = data.mode ?? '';
        this.originMs = data.originMs ?? 0;
        this.startMs = data.startMs ?? 0;
        this.endMs = data.endMs ?? 0;
        this.text = data.text ?? '';
        this.words = data.words ?? [];
        this.updatedAt = data.updatedAt ?? dayjs.utc();
    }

    /** The row of one engine statement: the engine's own bounds are kept as is. */
    public static create(
        encounterId: string,
        sourceId: string,
        mode: string,
        originMs: number,
        statement: SpeechStatement,
    ): SpeechTrackStatement {
        return new SpeechTrackStatement({
            encounterId,
            sourceId,
            mode,
            originMs,
            startMs: statement.startMs,
            endMs: statement.endMs,
            text: statement.text,
            words: [...statement.words],
        });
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

    public getMode(): string {
        return this.mode;
    }

    public getOriginMs(): number {
        return this.originMs;
    }

    public getSourceId(): string {
        return this.sourceId;
    }

    public getStartMs(): number {
        return this.startMs;
    }

    public getText(): string {
        return this.text;
    }

    public getUpdatedAt(): Dayjs {
        return this.updatedAt;
    }

    public getUuid(): string {
        return this.uuid;
    }

    public getWords(): SpeechWord[] {
        return this.words;
    }
}

SpeechTrackStatementSchema.setClass(SpeechTrackStatement);
