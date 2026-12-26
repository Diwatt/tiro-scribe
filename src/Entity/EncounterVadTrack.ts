import { defineEntity, p } from '@mikro-orm/core';
import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import { v4 as uuidv4 } from 'uuid';
import { DayjsType } from '@/Database/DayjsType';
import { EncounterVadTrackRepository } from '@/Repository/EncounterVadTrackRepository';
import { Encounter } from './Encounter';

dayjs.extend(utc);

/**
 * EncounterVadTrack - the Silero speech probability track the vad step produced
 * for the whole encounter, one row per encounter replaced in place on a replay.
 * The diarization replay reads it back without running the VAD again; the row
 * follows the encounter's cascade.
 */
const EncounterVadTrackSchema = defineEntity({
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

export class EncounterVadTrack extends EncounterVadTrackSchema.class {
    public constructor(data: Partial<EncounterVadTrack> = {}) {
        super();
        this.uuid = data.uuid ?? uuidv4();
        this.createdAt = data.createdAt ?? dayjs.utc();
        this.encounterId = data.encounterId ?? '';
        this.modelVersion = data.modelVersion ?? '';
        this.nbFrames = data.nbFrames ?? 0;
        this.probabilitiesBase64 = data.probabilitiesBase64 ?? '';
        this.updatedAt = data.updatedAt ?? dayjs.utc();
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

EncounterVadTrackSchema.setClass(EncounterVadTrack);
