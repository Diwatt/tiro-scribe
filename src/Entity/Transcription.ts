import { defineEntity, p } from '@mikro-orm/core';
import { v4 as uuidv4 } from 'uuid';
import { PipelineException } from '@/Exception';
import { Encounter } from './Encounter';
import { SpeechTurn } from './SpeechTurn';

/**
 * Transcription entity: list of speechTurns (raw ASR output) and model metadata per encounter.
 * Only speechTurns (SpeechTurn[]) and modelName, modelVersion, modelFileChecksum; no server-side analysis.
 * Time coherence: SpeechTurn.startTime and endTime are in milliseconds from recording start (same time base as ProsodyMetrics VoiceFrame and Encounter.totalDuration).
 * One-to-one with Encounter; cascade delete when encounter is removed.
 */
const Schema = defineEntity({
    name: 'Transcription',
    tableName: 'transcriptions',
    properties: {
        uuid: p
            .uuid()
            .length(36)
            .primary()
            .onCreate(() => uuidv4()),
        /** Owning 1:1 FK to the encounter; mapToPk keeps the scalar surface consistent with
            the other encounter children (Patient, QueueItem, ProsodyMetrics).
            Lazy builder: breaks the Encounter -> Repository -> Transcription -> Encounter cycle. */
        encounterId: () => p.oneToOne(Encounter).mapToPk().deleteRule('cascade'),
        /** ASR model name (e.g. asr-whisper-large-v3-turbo-int8). */
        modelName: p.string().length(64).default(''),
        /** ASR model version (e.g. 3.1). */
        modelVersion: p.string().length(16).default(''),
        /** Combined checksum of the bundle files the catalogue declared for the ASR model
            (sha256 of the sorted per-file digests; trace only, never an invalidation key). */
        modelFileChecksum: p.string().length(64).default(''),
        /** Time-series of speechTurns (raw Whisper/ASR output). */
        speechTurns: p.json<SpeechTurn[]>().onCreate(() => []),
    },
});

type TranscriptionInput = Pick<Transcription, 'encounterId'> &
    Partial<Pick<Transcription, 'uuid' | 'modelName' | 'modelVersion' | 'modelFileChecksum' | 'speechTurns'>>;

export class Transcription extends Schema.class {
    public constructor(data: TranscriptionInput) {
        super();
        this.modelFileChecksum = '';
        this.modelName = '';
        this.modelVersion = '';
        this.speechTurns = [];
        this.uuid = uuidv4();
        Object.assign(this, data);
    }

    public getEncounterId(): string {
        return this.encounterId;
    }

    public getModelFileChecksum(): string {
        return this.modelFileChecksum;
    }

    public getModelName(): string {
        return this.modelName;
    }

    public getModelVersion(): string {
        return this.modelVersion;
    }

    /** The first speech turn's text, empty without any turn. */
    public getOpeningWords(): string {
        return this.speechTurns[0]?.text ?? '';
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

    /** Applies the diarization outcome turn by turn (same order, same ids):
     * only the speaker label and confidence move. */
    public applySpeakerAttribution(attributedTurns: readonly SpeechTurn[]): void {
        this.assertSameTurns(attributedTurns, 'speaker attribution');
        this.speechTurns = this.speechTurns.map((turn, index) => {
            const attributed = attributedTurns[index] as SpeechTurn;

            return SpeechTurn.withAttribution(
                turn,
                attributed.speakerLabel,
                attributed.speakerConfidence,
                attributed.speakerEvidence,
            );
        });
    }

    /** Every turn back to unattributed: the text, bounds and segment plan stay. */
    public resetSpeakerAttribution(): void {
        this.speechTurns = this.speechTurns.map((turn) => SpeechTurn.withoutAttribution(turn));
    }

    /** Whether the diarization pass already labelled the turns. */
    public hasSpeakerAttribution(): boolean {
        return this.speechTurns.some(
            (turn) => turn.speakerLabel !== SpeechTurn.UNATTRIBUTED_SPEAKER_LABEL || turn.speakerConfidence !== null,
        );
    }

    public setEncounterId(value: string): void {
        this.encounterId = value;
    }

    public setModelFileChecksum(value: string): void {
        this.modelFileChecksum = value;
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

    private assertSameTurns(turns: readonly SpeechTurn[], label: string): void {
        if (turns.length !== this.speechTurns.length) {
            throw new PipelineException(
                `The ${label} carries ${turns.length} turns for ${this.speechTurns.length} stored turns`,
            );
        }
        this.speechTurns.forEach((turn, index) => {
            if ((turns[index] as SpeechTurn).id !== turn.id) {
                throw new PipelineException(`The ${label} mismatches the stored turn ${turn.id}`);
            }
        });
    }

    private static inReadingOrder(turns: SpeechTurn[]): SpeechTurn[] {
        return [...turns].sort((first, second) => first.startTime - second.startTime);
    }

    private turnsOutsideSegment(segmentIndex: number): SpeechTurn[] {
        return this.speechTurns.filter((turn) => turn.segmentIndex !== segmentIndex);
    }
}

Schema.setClass(Transcription);
