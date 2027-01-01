import type { SpeechTurn } from '@/Entity/SpeechTurn';
import type { TurnVoiceprintCollection } from './TurnVoiceprintCollection';
import type { VoiceCentroidPair, VoiceCluster } from './VoiceCentroidPair';
import { VoiceLabel } from './VoiceLabel';
import type { VoiceprintVector } from './VoiceprintVector';

/**
 * TurnSelection - the long turns a session-wide pass may relabel: the ones at
 * or above the duration floor that a phrase actually covers, with the
 * voiceprint each one carries. The selection never mutates; the pass reads it,
 * splits it and asks it for the labels its clusters imply.
 */
export class TurnSelection {
    private constructor(
        private readonly turns: readonly SpeechTurn[],
        private readonly indexes: readonly number[],
        private readonly vectorsByIndex: ReadonlyMap<number, VoiceprintVector>,
    ) {}

    public static of(
        turns: readonly SpeechTurn[],
        voiceprints: TurnVoiceprintCollection,
        minTurnMs: number,
    ): TurnSelection {
        const indexes: number[] = [];
        const vectorsByIndex = new Map<number, VoiceprintVector>();
        turns.forEach((turn, index) => {
            const voiceprint = voiceprints.getVector(index);
            if (voiceprint === undefined || turn.endTime - turn.startTime < minTurnMs) {
                return;
            }
            indexes.push(index);
            vectorsByIndex.set(index, voiceprint);
        });

        return new TurnSelection(turns, indexes, vectorsByIndex);
    }

    public getNbTurns(): number {
        return this.indexes.length;
    }

    public getVectors(): readonly VoiceprintVector[] {
        return this.indexes.map((index) => this.vectorsByIndex.get(index) as VoiceprintVector);
    }

    public getVectorsWithLabel(label: string): readonly VoiceprintVector[] {
        return this.indexes
            .filter((index) => (this.turns[index] as SpeechTurn).speakerLabel === label)
            .map((index) => this.vectorsByIndex.get(index) as VoiceprintVector);
    }

    /** Revised labels by turn index; a turn already carrying its cluster's label stays out. */
    public relabel(
        centroids: VoiceCentroidPair,
        therapistCluster: VoiceCluster,
    ): ReadonlyMap<number, string> {
        const revised = new Map<number, string>();
        for (const index of this.indexes) {
            const isTherapist =
                centroids.getCluster(this.vectorsByIndex.get(index) as VoiceprintVector) === therapistCluster;
            const label = isTherapist ? VoiceLabel.THERAPIST : VoiceLabel.PATIENT;
            if (label !== (this.turns[index] as SpeechTurn).speakerLabel) {
                revised.set(index, label);
            }
        }

        return revised;
    }
}
