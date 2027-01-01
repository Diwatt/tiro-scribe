import { defineEntity, p } from '@mikro-orm/core';
import dayjs from 'dayjs';
import { v4 as uuidv4 } from 'uuid';
import { DayjsType } from '@/Database/DayjsType';
import { EncounterNoteRepository } from '@/Repository/EncounterNoteRepository';
import { Encounter } from './Encounter';

/**
 * EncounterNote - the therapist's own notes of one encounter: one free-text row
 * per encounter, in the same encrypted database as the rest. Tiro only ever
 * writes what the therapist typed; the row follows the encounter's cascade.
 */
const Schema = defineEntity({
    name: 'EncounterNote',
    tableName: 'encounter_notes',
    repository: () => EncounterNoteRepository,
    properties: {
        uuid: p
            .uuid()
            .length(36)
            .primary()
            .onCreate(() => uuidv4()),
        createdAt: p.type(DayjsType).onCreate(() => dayjs.utc()),
        encounterId: p.oneToOne(Encounter).mapToPk().deleteRule('cascade'),
        text: p.text().default(''),
        updatedAt: p
            .type(DayjsType)
            .onCreate(() => dayjs.utc())
            .onUpdate(() => dayjs.utc()),
    },
});

type EncounterNoteInput = Pick<EncounterNote, 'encounterId'> &
    Partial<Pick<EncounterNote, 'uuid' | 'createdAt' | 'text' | 'updatedAt'>>;

export class EncounterNote extends Schema.class {
    public constructor(data: EncounterNoteInput) {
        super();
        this.createdAt = dayjs.utc();
        this.text = '';
        this.updatedAt = dayjs.utc();
        this.uuid = uuidv4();
        Object.assign(this, data);
    }

    public applyText(text: string): void {
        this.text = text;
    }

    public getEncounterId(): string {
        return this.encounterId;
    }

    public getText(): string {
        return this.text;
    }

    public getUuid(): string {
        return this.uuid;
    }
}

Schema.setClass(EncounterNote);
