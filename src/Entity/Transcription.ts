/**
 * Transcription entity: list of speechTurns (raw ASR output) and model metadata per encounter.
 * Only speechTurns (SpeechTurn[]) and modelName, modelVersion, modelFileChecksum; no server-side analysis.
 * Time coherence: SpeechTurn.startTime and endTime are in milliseconds from recording start (same time base as ProsodyMetrics VoiceFrame and Encounter.totalDuration).
 * One-to-one with Encounter; cascade delete when encounter is removed.
 */

import { defineEntity, p } from '@mikro-orm/core';
import { v4 as uuidv4 } from 'uuid';
import { PipelineException } from '@/Exception';
import { Encounter } from './Encounter';
import { SpeechTurn } from './SpeechTurn';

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
        /** Combined checksum of the bundle files the catalogue declared for the ASR model
            (sha256 of the sorted per-file digests; trace only, never an invalidation key). */
        modelFileChecksum: p.string().length(64).default(''),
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
        this.modelFileChecksum = data.modelFileChecksum ?? '';
        this.speechTurns = data.speechTurns ?? [];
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

    /** Applies the LLM arbitration: the turns may be relabelled or split, so
     * the list is accepted whole - the bounds still cover the stored stream and
     * every id is either a stored turn or one of its two halves. */
    public applySpeakerArbitration(arbitratedTurns: readonly SpeechTurn[]): void {
        this.assertArbitratedTurns(arbitratedTurns);
        this.speechTurns = Transcription.inReadingOrder([...arbitratedTurns]);
    }

    /** Every turn back to what the diarization produced: the split halves
     * concatenate back to their parent, the overridden labels return, the text,
     * bounds and confidence stay. */
    public resetSpeakerArbitration(): void {
        const halvesByParentId = new Map<string, SpeechTurn[]>();
        const restored: SpeechTurn[] = [];
        for (const turn of this.speechTurns) {
            if (turn.arbitrationParentId === null) {
                restored.push(SpeechTurn.withoutArbitration(turn));
                continue;
            }
            halvesByParentId.set(turn.arbitrationParentId, [
                ...(halvesByParentId.get(turn.arbitrationParentId) ?? []),
                turn,
            ]);
        }
        for (const halves of halvesByParentId.values()) {
            restored.push(SpeechTurn.restoreFromSplit(halves));
        }
        this.speechTurns = Transcription.inReadingOrder(restored);
    }

    /** Whether the LLM arbitration already overrode at least one label. */
    public hasSpeakerArbitration(): boolean {
        return this.speechTurns.some((turn) => turn.diarizedSpeakerLabel !== null);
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

    private assertArbitratedTurns(arbitratedTurns: readonly SpeechTurn[]): void {
        if (arbitratedTurns.length === 0) {
            throw new PipelineException('The speaker arbitration returned no turn');
        }
        const storedFirst = this.speechTurns[0];
        const storedLast = this.speechTurns[this.speechTurns.length - 1];
        if (
            storedFirst !== undefined &&
            ((arbitratedTurns[0] as SpeechTurn).startTime !== storedFirst.startTime ||
                (arbitratedTurns[arbitratedTurns.length - 1] as SpeechTurn).endTime !== (storedLast as SpeechTurn).endTime)
        ) {
            throw new PipelineException('The speaker arbitration does not cover the stored stream');
        }
        const storedIds = new Set(this.speechTurns.map((turn) => turn.id));
        for (const turn of arbitratedTurns) {
            const parentId = turn.arbitrationParentId;
            if (parentId === null ? !storedIds.has(turn.id) : !storedIds.has(parentId)) {
                throw new PipelineException(`The speaker arbitration introduces the unknown turn ${turn.id}`);
            }
        }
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

TranscriptionSchema.setClass(Transcription);
