import { defineEntity, p } from '@mikro-orm/core';
import type { Dayjs } from 'dayjs';
import dayjs from 'dayjs';
import { v4 as uuidv4 } from 'uuid';
import { DayjsType } from '@/Database/DayjsType';
import { EncounterVadTrackRepository } from '@/Repository/EncounterVadTrackRepository';
import { Encounter } from './Encounter';

/**
 * EncounterVadTrack - the Silero speech probability track the vad step produced
 * for the whole encounter, one row per encounter replaced in place on a replay.
 * The diarization replay reads it back without running the VAD again; the row
 * follows the encounter's cascade.
 */
const Schema = defineEntity({
    name: 'EncounterVadTrack',
    tableName: 'encounter_vad_tracks',
    repository: () => EncounterVadTrackRepository,
    properties: {
        uuid: p
            .uuid()
            .length(36)
            .primary()
            .onCreate(() => uuidv4()),
        createdAt: p.type(DayjsType).onCreate(() => dayjs.utc()),
        encounterId: p.oneToOne(Encounter).mapToPk().deleteRule('cascade'),
        /** The VAD model version that produced the probabilities. */
        modelVersion: p.string().length(32).default(''),
        nbFrames: p.integer().default(0),
        /** Base64 little-endian float32 probabilities, one per VAD frame. */
        probabilitiesBase64: p.text().default(''),
        updatedAt: p
            .type(DayjsType)
            .onCreate(() => dayjs.utc())
            .onUpdate(() => dayjs.utc()),
    },
});

type EncounterVadTrackInput = Pick<EncounterVadTrack, 'encounterId'> &
    Partial<
        Pick<
            EncounterVadTrack,
            'uuid' | 'createdAt' | 'updatedAt' | 'modelVersion' | 'nbFrames' | 'probabilitiesBase64'
        >
    >;

export class EncounterVadTrack extends Schema.class {
    public constructor(data: EncounterVadTrackInput) {
        super();
        this.createdAt = dayjs.utc();
        this.modelVersion = '';
        this.nbFrames = 0;
        this.probabilitiesBase64 = '';
        this.updatedAt = dayjs.utc();
        this.uuid = uuidv4();
        Object.assign(this, data);
    }

    public applyTrack(modelVersion: string, nbFrames: number, probabilitiesBase64: string): void {
        this.modelVersion = modelVersion;
        this.nbFrames = nbFrames;
        this.probabilitiesBase64 = probabilitiesBase64;
    }

    public getEncounterId(): string {
        return this.encounterId;
    }

    public getModelVersion(): string {
        return this.modelVersion;
    }

    public getNbFrames(): number {
        return this.nbFrames;
    }

    public getProbabilitiesBase64(): string {
        return this.probabilitiesBase64;
    }

    public getUuid(): string {
        return this.uuid;
    }
}

Schema.setClass(EncounterVadTrack);
