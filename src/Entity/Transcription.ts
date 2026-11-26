/**
 * Transcription entity: list of speechTurns (raw ASR output) and model metadata per encounter.
 * Only speechTurns (SpeechTurn[]) and modelName, modelVersion; no server-side analysis.
 * Time coherence: SpeechTurn.startTime and endTime are in milliseconds from recording start (same time base as ProsodyMetrics VoiceFrame and Encounter.totalDuration).
 * One-to-one with Encounter; cascade delete when encounter is removed.
 */

import { defineEntity, p } from '@mikro-orm/core';
import { v4 as uuidv4 } from 'uuid';
import { Encounter } from './Encounter';

/** One speech unit; raw ASR output. startTime/endTime in milliseconds from recording start.
    speakerLabel stays UNATTRIBUTED_SPEAKER_LABEL until the diarization pass; speakerConfidence
    is null before diarization (never attributed), then carries the attribution reliability
    (0-1): 1 = one measured voice span, diluted when the unit straddles speakers or its label
    was deduced, 0 when attributed from a stream that held no measurable voice.
    segmentIndex is the planned ASR segment that produced the unit (the per-segment
    checkpoint key); pre-pipeline whole-stream runs store 0. */
export class SpeechTurn {
    public static readonly UNATTRIBUTED_SPEAKER_LABEL = 'unattributed';

    public constructor(
        public id: string,
        public startTime: number,
        public endTime: number,
        public text: string,
        public speakerLabel: string,
        public confidence: number,
        /** BCP-47-ish tag predicted by the multilingual ASR (e.g. 'fr'); null when unknown. */
        public languageTag: string | null = null,
        /** null before the diarization pass; 0-1 attribution reliability afterwards. */
        public speakerConfidence: number | null = null,
        public segmentIndex = 0,
    ) {}
}

const TranscriptionSchema = defineEntity({
    name: 'Transcription',
    tableName: 'transcriptions',
    properties: {
        uuid: p
            .uuid()
            .length(36)
            .primary()
            .onCreate(() => uuidv4()),
        /** Owning 1:1 FK to the encounter; mapToPk keeps the scalar surface consistent with
            the other encounter children (Patient, QueueItem, ProsodyMetrics). */
        encounterId: p.oneToOne(Encounter).mapToPk().deleteRule('cascade'),
        /** ASR model name (e.g. asr-whisper-large-v3-turbo-int8). */
        modelName: p.string().length(64).default(''),
        /** ASR model version (e.g. 3.1). */
        modelVersion: p.string().length(16).default(''),
        /** Time-series of speechTurns (raw Whisper/ASR output). */
        speechTurns: p.json<SpeechTurn[]>().onCreate(() => []),
    },
});

export class Transcription extends TranscriptionSchema.class {
    public constructor(data: Partial<Transcription> = {}) {
        super();
        this.uuid = data.uuid ?? uuidv4();
        this.encounterId = data.encounterId ?? '';
        this.modelName = data.modelName ?? '';
        this.modelVersion = data.modelVersion ?? '';
        this.speechTurns = data.speechTurns ?? [];
    }

    public getEncounterId(): string {
        return this.encounterId;
    }

    public getModelName(): string {
        return this.modelName;
    }

    public getModelVersion(): string {
        return this.modelVersion;
    }

    public getSpeechTurns(): SpeechTurn[] {
        return this.speechTurns;
    }

    /** The audio lasts until the latest speechTurn ends. */
    public getTotalDurationMs(): number {
        let latestEndMs = 0;
        for (const speechTurn of this.speechTurns) {
            latestEndMs = Math.max(latestEndMs, speechTurn.endTime);
        }

        return latestEndMs;
    }

    public getUuid(): string {
        return this.uuid;
    }

    /** Replaces the speechTurns of one planned ASR segment, keeping the whole
     * list in reading order: replaying a segment never duplicates its units, and
     * pre-pipeline whole-stream turns (no segmentIndex in the stored JSON) are kept. */
    public replaceSegmentTurns(segmentIndex: number, turns: SpeechTurn[]): void {
        const kept = this.turnsOutsideSegment(segmentIndex);
        this.speechTurns = Transcription.inReadingOrder([...kept, ...turns]);
    }

    public setEncounterId(value: string): void {
        this.encounterId = value;
    }

    public setModelName(value: string): void {
        this.modelName = value;
    }

    public setModelVersion(value: string): void {
        this.modelVersion = value;
    }

    public setSpeechTurns(value: SpeechTurn[]): void {
        this.speechTurns = value;
    }

    public setUuid(value: string): void {
        this.uuid = value;
    }

    private static inReadingOrder(turns: SpeechTurn[]): SpeechTurn[] {
        return [...turns].sort((first, second) => first.startTime - second.startTime);
    }

    private turnsOutsideSegment(segmentIndex: number): SpeechTurn[] {
        return this.speechTurns.filter((turn) => turn.segmentIndex !== segmentIndex);
    }
}

TranscriptionSchema.setClass(Transcription);
