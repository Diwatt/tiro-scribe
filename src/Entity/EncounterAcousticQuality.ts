import { defineEntity, p } from '@mikro-orm/core';
import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import { v4 as uuidv4 } from 'uuid';
import { DayjsType } from '@/Database/DayjsType';
import { EncounterAcousticQualityRepository } from '@/Repository/EncounterAcousticQualityRepository';
import { Encounter } from './Encounter';

dayjs.extend(utc);

/**
 * EncounterAcousticQuality - the session acoustic guard measured by the
 * prosody step before the audio is shredded: speech-over-noise ratio, levels
 * and device model. One row per encounter; a replay updates it in place.
 */
const EncounterAcousticQualitySchema = defineEntity({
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
        encounterId: p.oneToOne(Encounter).mapToPk().deleteRule('cascade'),
        /** Median speech frame level minus the p20 silence floor, in dB. */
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

export class EncounterAcousticQuality extends EncounterAcousticQualitySchema.class {
    public constructor(data: Partial<EncounterAcousticQuality> = {}) {
        super();
        Object.assign(this, EncounterAcousticQuality.initialValues(), data);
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

    private static initialValues(): Partial<EncounterAcousticQuality> {
        return {
            uuid: uuidv4(),
            createdAt: dayjs.utc(),
            encounterId: '',
            signalToNoiseDb: null,
            speechLevelDbfs: null,
            noiseFloorDbfs: null,
            voiceActivityIntervals: null,
            deviceModel: '',
            dspVersion: '',
            updatedAt: dayjs.utc(),
        };
    }
}

EncounterAcousticQualitySchema.setClass(EncounterAcousticQuality);
