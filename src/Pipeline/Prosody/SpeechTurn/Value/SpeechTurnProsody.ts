import {
    IntensityMeasure,
    PitchMeasure,
    SpeechRateMeasure,
    TurnProsodyMeasure,
    VoicedFrameShare,
    VoiceQuality,
} from '@/Entity';
import type { PitchEstimate } from '@/InferenceModel/Pitch';
import { IntensitySummary } from './IntensitySummary';
import { PitchHistogram } from './PitchHistogram';
import { PitchSummary } from './PitchSummary';
import { SpeechRateSummary } from './SpeechRateSummary';

/**
 * SpeechTurnProsody - the prosody measured on one attributed SpeechTurn from
 * its raw PCM before the audio is destroyed: pitch, intensity, speech rate,
 * pitch histogram and syllable count.
 */
export class SpeechTurnProsody {
    public static create(
        estimates: readonly PitchEstimate[],
        levelsDbfs: readonly number[],
        nbWords: number,
        durationMs: number,
        nbSyllables: number,
        highFrequencyEnergyRatioDb: number | null,
        voicePeriodicityDb: number | null,
    ): SpeechTurnProsody {
        return new SpeechTurnProsody(
            PitchSummary.of(estimates),
            IntensitySummary.ofLevels(levelsDbfs),
            SpeechRateSummary.of(nbWords, durationMs),
            PitchHistogram.ofEstimates(estimates),
            nbSyllables,
            highFrequencyEnergyRatioDb,
            voicePeriodicityDb,
        );
    }

    public constructor(
        public readonly pitch: PitchSummary,
        public readonly intensity: IntensitySummary,
        public readonly speechRate: SpeechRateSummary,
        public readonly pitchHistogram: PitchHistogram,
        public readonly nbSyllables: number,
        public readonly highFrequencyEnergyRatioDb: number | null,
        public readonly voicePeriodicityDb: number | null,
    ) {}

    public getTurnProsodyMeasure(): TurnProsodyMeasure {
        return new TurnProsodyMeasure(
            new VoicedFrameShare(this.pitch.nbFrames, this.pitch.voicedRatio),
            new PitchMeasure(this.pitch.medianHz, this.pitch.dispersionSemitones, [...this.pitchHistogram.counts]),
            new IntensityMeasure(this.intensity.averageDbfs, this.intensity.dispersionDb),
            new SpeechRateMeasure(this.speechRate.wordsPerMinute, this.nbSyllables),
            new VoiceQuality(this.highFrequencyEnergyRatioDb, this.voicePeriodicityDb),
        );
    }
}
