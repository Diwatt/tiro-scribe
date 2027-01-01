import { defineEntity, p } from '@mikro-orm/core';
import dayjs from 'dayjs';
import { v4 as uuidv4 } from 'uuid';
import { DayjsType } from '@/Database/DayjsType';
import { TurnProsodyRecordRepository } from '@/Repository/TurnProsodyRecordRepository';
import { Encounter } from './Encounter';
import type { SpeechTurn } from './SpeechTurn';
import type { TurnProsodyMeasure } from './Value/TurnProsodyMeasure';

/**
 * TurnProsodyRecord - persisted prosody summary of one attributed turn: the
 * acoustic markers measured before the audio is shredded plus the compact F0
 * histogram. Keyed by (encounter, turnId): a replay replaces the row.
 */
const Schema = defineEntity({
    name: 'TurnProsodyRecord',
    tableName: 'turn_prosody_records',
    repository: () => TurnProsodyRecordRepository,
    properties: {
        uuid: p
            .uuid()
            .length(36)
            .primary()
            .onCreate(() => uuidv4()),
        createdAt: p.type(DayjsType).onCreate(() => dayjs.utc()),
        encounterId: p.manyToOne(Encounter).deleteRule('cascade').mapToPk(),
        /** The SpeechTurn id the metrics belong to: the replay replacement key. */
        turnId: p.string().length(36).default(''),
        /** The ASR segment the turn came from, kept for the per-segment aggregates. */
        segmentIndex: p.integer().default(0),
        /** The speaker label at compute time; a later correction never rewrites this row. */
        speakerLabel: p.string().length(32).default(''),
        startTime: p.integer().default(0),
        endTime: p.integer().default(0),
        nbFrames: p.integer().default(0),
        voicedRatio: p.type('double').$type<number>().default(0),
        medianPitchHz: p.type('double').$type<number>().default(0),
        pitchDispersionSemitones: p.type('double').$type<number>().default(0),
        averageIntensityDbfs: p.type('double').$type<number>().default(0),
        intensityDispersionDb: p.type('double').$type<number>().default(0),
        speakingRateWordsPerMinute: p.type('double').$type<number>().default(0),
        /** Acoustic syllable count on the turn frames; null on legacy rows. */
        nbSyllables: p.integer().nullable(),
        /** Compact voiced F0 histogram (77 counts on 0.5-semitone bins from 50 Hz); null on legacy rows. */
        pitchHistogram: p.json<number[]>().nullable(),
        /** The CREPE bundle the pitch was measured with. */
        modelName: p.string().length(64).default(''),
        modelVersion: p.string().length(16).default(''),
        /** Energy above 1 kHz over the energy below 1 kHz, in decibels; null on legacy rows. */
        highFrequencyEnergyRatioDb: p.type('double').$type<number>().nullable(),
        /** How periodic the turn's voice is, in decibels; null on legacy rows. */
        voicePeriodicityDb: p.type('double').$type<number>().nullable(),
        /** The DSP algorithm version of the intensity and rate measures. */
        dspVersion: p.string().length(32).default(''),
        updatedAt: p
            .type(DayjsType)
            .onCreate(() => dayjs.utc())
            .onUpdate(() => dayjs.utc()),
    },
    uniques: [{ properties: ['encounterId', 'turnId'] }],
});

type TurnProsodyMetricsInput = Pick<TurnProsodyRecord, 'encounterId'> &
    Partial<
        Pick<
            TurnProsodyRecord,
            | 'uuid'
            | 'createdAt'
            | 'updatedAt'
            | 'turnId'
            | 'segmentIndex'
            | 'speakerLabel'
            | 'startTime'
            | 'endTime'
            | 'nbFrames'
            | 'voicedRatio'
            | 'medianPitchHz'
            | 'pitchDispersionSemitones'
            | 'averageIntensityDbfs'
            | 'intensityDispersionDb'
            | 'speakingRateWordsPerMinute'
            | 'nbSyllables'
            | 'pitchHistogram'
            | 'highFrequencyEnergyRatioDb'
            | 'voicePeriodicityDb'
            | 'modelName'
            | 'modelVersion'
            | 'dspVersion'
        >
    >;

export class TurnProsodyRecord extends Schema.class {
    public constructor(data: TurnProsodyMetricsInput) {
        super();
        this.averageIntensityDbfs = 0;
        this.createdAt = dayjs.utc();
        this.dspVersion = '';
        this.endTime = 0;
        this.highFrequencyEnergyRatioDb = null;
        this.intensityDispersionDb = 0;
        this.medianPitchHz = 0;
        this.modelName = '';
        this.modelVersion = '';
        this.nbFrames = 0;
        this.nbSyllables = null;
        this.pitchDispersionSemitones = 0;
        this.pitchHistogram = null;
        this.segmentIndex = 0;
        this.speakerLabel = '';
        this.speakingRateWordsPerMinute = 0;
        this.startTime = 0;
        this.turnId = '';
        this.updatedAt = dayjs.utc();
        this.uuid = uuidv4();
        this.voicePeriodicityDb = null;
        this.voicedRatio = 0;
        Object.assign(this, data);
    }

    public static createForTurn(
        encounterId: string,
        turn: SpeechTurn,
        measure: TurnProsodyMeasure,
        modelName: string,
        modelVersion: string,
        dspVersion: string,
    ): TurnProsodyRecord {
        return new TurnProsodyRecord({
            encounterId,
            turnId: turn.id,
            segmentIndex: turn.segmentIndex,
            speakerLabel: turn.speakerLabel,
            startTime: turn.startTime,
            endTime: turn.endTime,
            nbFrames: measure.coverage.nbFrames,
            voicedRatio: measure.coverage.voicedRatio,
            medianPitchHz: measure.pitch.medianHz,
            pitchDispersionSemitones: measure.pitch.dispersionSemitones,
            averageIntensityDbfs: measure.intensity.averageDbfs,
            intensityDispersionDb: measure.intensity.dispersionDb,
            speakingRateWordsPerMinute: measure.speechRate.wordsPerMinute,
            nbSyllables: measure.speechRate.nbSyllables,
            pitchHistogram: [...measure.pitch.histogram],
            highFrequencyEnergyRatioDb: measure.voiceQuality.highFrequencyEnergyRatioDb,
            voicePeriodicityDb: measure.voiceQuality.voicePeriodicityDb,
            modelName,
            modelVersion,
            dspVersion,
        });
    }

    public static createIntensityOnlyForTurn(
        encounterId: string,
        turn: SpeechTurn,
        averageIntensityDbfs: number,
        intensityDispersionDb: number,
        dspVersion: string,
    ): TurnProsodyRecord {
        return new TurnProsodyRecord({
            encounterId,
            turnId: turn.id,
            segmentIndex: turn.segmentIndex,
            speakerLabel: turn.speakerLabel,
            startTime: turn.startTime,
            endTime: turn.endTime,
            averageIntensityDbfs,
            intensityDispersionDb,
            dspVersion,
        });
    }

    public getHighFrequencyEnergyRatioDb(): number | null {
        return this.highFrequencyEnergyRatioDb ?? null;
    }

    public getVoicePeriodicityDb(): number | null {
        return this.voicePeriodicityDb ?? null;
    }

    public getDspVersion(): string {
        return this.dspVersion;
    }

    /** Overwrites the measure of this turn in place, keeping the row identity
     * (uuid, createdAt): a replay updates the row it already wrote. */
    public applyMeasurements(source: TurnProsodyRecord): void {
        this.segmentIndex = source.segmentIndex;
        this.speakerLabel = source.speakerLabel;
        this.startTime = source.startTime;
        this.endTime = source.endTime;
        this.nbFrames = source.nbFrames;
        this.voicedRatio = source.voicedRatio;
        this.medianPitchHz = source.medianPitchHz;
        this.pitchDispersionSemitones = source.pitchDispersionSemitones;
        this.averageIntensityDbfs = source.averageIntensityDbfs;
        this.intensityDispersionDb = source.intensityDispersionDb;
        this.speakingRateWordsPerMinute = source.speakingRateWordsPerMinute;
        this.nbSyllables = source.nbSyllables ?? null;
        this.pitchHistogram = source.pitchHistogram;
        this.highFrequencyEnergyRatioDb = source.highFrequencyEnergyRatioDb ?? null;
        this.voicePeriodicityDb = source.voicePeriodicityDb ?? null;
        this.modelName = source.modelName;
        this.modelVersion = source.modelVersion;
        this.dspVersion = source.dspVersion;
    }

    public getEncounterId(): string {
        return this.encounterId;
    }

    public getEndTime(): number {
        return this.endTime;
    }

    public getIntensityDispersionDb(): number {
        return this.intensityDispersionDb;
    }

    public getAverageIntensityDbfs(): number {
        return this.averageIntensityDbfs;
    }

    public getMedianPitchHz(): number {
        return this.medianPitchHz;
    }

    public getModelName(): string {
        return this.modelName;
    }

    public getModelVersion(): string {
        return this.modelVersion;
    }

    public getNbFrames(): number {
        return this.nbFrames;
    }

    public getNbSyllables(): number | null {
        return this.nbSyllables ?? null;
    }

    public getPitchDispersionSemitones(): number {
        return this.pitchDispersionSemitones;
    }

    public getPitchHistogram(): readonly number[] | null {
        return this.pitchHistogram ?? null;
    }

    public getSegmentIndex(): number {
        return this.segmentIndex;
    }

    public getSpeakerLabel(): string {
        return this.speakerLabel;
    }

    public getSpeakingRateWordsPerMinute(): number {
        return this.speakingRateWordsPerMinute;
    }

    public getStartTime(): number {
        return this.startTime;
    }

    public getTurnId(): string {
        return this.turnId;
    }

    public getUuid(): string {
        return this.uuid;
    }

    public getVoicedRatio(): number {
        return this.voicedRatio;
    }
}

Schema.setClass(TurnProsodyRecord);
