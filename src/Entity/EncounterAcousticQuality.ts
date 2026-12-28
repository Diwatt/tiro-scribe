import { defineEntity, p } from '@mikro-orm/core';
import dayjs from 'dayjs';
import { v4 as uuidv4 } from 'uuid';
import { DayjsType } from '@/Database/DayjsType';
import { EncounterAcousticQualityRepository } from '@/Repository/EncounterAcousticQualityRepository';
import { Encounter } from './Encounter';

/**
 * EncounterAcousticQuality - the session acoustic guard measured by the
 * prosody step before the audio is shredded: speech-over-noise ratio, levels
 * and device model. One row per encounter; a replay updates it in place.
 */
const Schema = defineEntity({
    name: 'EncounterAcousticQuality',
    tableName: 'encounter_acoustic_qualities',
    repository: () => EncounterAcousticQualityRepository,
    properties: {
        uuid: p
            .uuid()
            .length(36)
            .primary()
            .onCreate(() => uuidv4()),
        createdAt: p.type(DayjsType).onCreate(() => dayjs.utc()),
        /** Lazy builder: breaks the Encounter -> Repository -> Quality -> Encounter cycle. */
        encounterId: () => p.oneToOne(Encounter).mapToPk().deleteRule('cascade'),
        /** Median speech frame level minus the p10 silence floor, in dB. */
        signalToNoiseDb: p.type('double').$type<number>().nullable(),
        speechLevelDbfs: p.type('double').$type<number>().nullable(),
        noiseFloorDbfs: p.type('double').$type<number>().nullable(),
        /** The compact voiced activity runs [startMs, endMs] on the Silero 32 ms grid; null on legacy rows. */
        voiceActivityIntervals: p.json<number[][]>().nullable(),
        /** Stable device model id (modelId or modelName): comparability key, never a user name. */
        deviceModel: p.string().length(64).default(''),
        /** The DSP version that measured the session quality. */
        dspVersion: p.string().length(32).default(''),
        updatedAt: p
            .type(DayjsType)
            .onCreate(() => dayjs.utc())
            .onUpdate(() => dayjs.utc()),
    },
});

type EncounterAcousticQualityInput = Pick<EncounterAcousticQuality, 'encounterId'> &
    Partial<
        Pick<
            EncounterAcousticQuality,
            | 'uuid'
            | 'createdAt'
            | 'updatedAt'
            | 'signalToNoiseDb'
            | 'speechLevelDbfs'
            | 'noiseFloorDbfs'
            | 'voiceActivityIntervals'
            | 'deviceModel'
            | 'dspVersion'
        >
    >;

export class EncounterAcousticQuality extends Schema.class {
    public constructor(data: EncounterAcousticQualityInput) {
        super();
        this.createdAt = dayjs.utc();
        this.deviceModel = '';
        this.dspVersion = '';
        this.noiseFloorDbfs = null;
        this.signalToNoiseDb = null;
        this.speechLevelDbfs = null;
        this.updatedAt = dayjs.utc();
        this.uuid = uuidv4();
        this.voiceActivityIntervals = null;
        Object.assign(this, data);
    }

    /** Overwrites the session quality in place, keeping the row identity. */
    public applyQuality(source: EncounterAcousticQuality): void {
        this.signalToNoiseDb = source.signalToNoiseDb;
        this.speechLevelDbfs = source.speechLevelDbfs;
        this.noiseFloorDbfs = source.noiseFloorDbfs;
        this.voiceActivityIntervals = source.voiceActivityIntervals;
        this.deviceModel = source.deviceModel;
        this.dspVersion = source.dspVersion;
    }

    public getDeviceModel(): string {
        return this.deviceModel;
    }

    public getDspVersion(): string {
        return this.dspVersion;
    }

    public getEncounterId(): string {
        return this.encounterId;
    }

    public getNoiseFloorDbfs(): number | null {
        return this.noiseFloorDbfs ?? null;
    }

    public getSignalToNoiseDb(): number | null {
        return this.signalToNoiseDb ?? null;
    }

    public getSpeechLevelDbfs(): number | null {
        return this.speechLevelDbfs ?? null;
    }

    public getVoiceActivityIntervals(): number[][] | null {
        return this.voiceActivityIntervals ?? null;
    }

    public getUuid(): string {
        return this.uuid;
    }
}

Schema.setClass(EncounterAcousticQuality);
