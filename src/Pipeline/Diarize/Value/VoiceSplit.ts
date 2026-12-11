import type { DiarizationCalibration } from './DiarizationCalibration';
import type { VoiceprintVector } from './PhraseVoiceprint';
import type { VoiceAssignment } from './VoiceAssignment';

/**
 * VoiceSplit - how the encounter's phrases split across its own voices: one
 * centroid per voice and the assignment of every phrase, plus the calibration that
 * gated the split. A single voice (monologue, single-speaker fixture) carries
 * one centroid. The split itself is computed by VoiceSplitter.
 */
export class VoiceSplit {
    public constructor(
        public readonly centroids: readonly VoiceprintVector[],
        public readonly assignments: readonly VoiceAssignment[],
        public readonly calibration: DiarizationCalibration,
    ) {}

    public isConfident(index: number): boolean {
        return this.assignments[index].confidence >= this.calibration.netMarginAbove;
    }

    public get isSingleVoice(): boolean {
        return this.centroids.length < 2;
    }
}
