import type { SpeechTurn } from '@/Entity/SpeechTurn';
import type { PhraseVoiceprint } from './PhraseVoiceprint';
import { VoiceprintVector } from './VoiceprintVector';

/**
 * TurnVoiceprintCollection - one unit-length voiceprint per ASR turn, aggregated from
 * the diarization phrases covering it, weighted by their overlap. The
 * diarizer embeds phrases, not turns, so this is the bridge a session-wide
 * pass needs; a turn no phrase covers simply has no vector.
 */
export class TurnVoiceprintCollection {
    private constructor(private readonly vectorsByIndex: ReadonlyMap<number, VoiceprintVector>) {}

    public static fromPhrases(
        turns: readonly SpeechTurn[],
        phrases: readonly PhraseVoiceprint[],
    ): TurnVoiceprintCollection {
        const dimension = phrases.length === 0 ? 0 : (phrases[0] as PhraseVoiceprint).vector.values.length;
        if (dimension === 0) {
            return new TurnVoiceprintCollection(new Map());
        }
        const vectorsByIndex = new Map<number, VoiceprintVector>();
        turns.forEach((turn, index) => {
            let coveredMs = 0;
            const sums = new Array<number>(dimension).fill(0);
            for (const phrase of phrases) {
                const overlapMs = Math.min(phrase.endMs, turn.endTime) - Math.max(phrase.startMs, turn.startTime);
                if (overlapMs <= 0 || phrase.vector.values.length !== dimension) {
                    continue;
                }
                coveredMs += overlapMs;
                phrase.vector.values.forEach((value, axis) => {
                    sums[axis] += value * overlapMs;
                });
            }
            if (coveredMs > 0) {
                vectorsByIndex.set(index, VoiceprintVector.fromValues(sums));
            }
        });

        return new TurnVoiceprintCollection(vectorsByIndex);
    }

    public getVector(index: number): VoiceprintVector | undefined {
        return this.vectorsByIndex.get(index);
    }

    public has(index: number): boolean {
        return this.vectorsByIndex.has(index);
    }
}
