import { Container } from '@/Core/Container';
import { PipelineException } from '@/Exception';

/**
 * ProsodyMeasurePolicy - thresholds of the encounter prosody measures: real and
 * long pauses, physiological bounds, confidence and coverage floors, curve
 * resolution. The defaults are the shipped ones; the analyzer reads this injected
 * policy instead of constants of its own.
 */
export class ProsodyMeasurePolicy {
    public static readonly DEFAULT_LONG_PAUSE_MS = 2_000;
    /** A silence longer than this is a measurement gap, not a pause. */
    public static readonly DEFAULT_MAX_PAUSE_MS = 30_000;
    /** Below this, a gap is a consonant micro-occlusion, not a real pause. */
    public static readonly DEFAULT_MIN_PAUSE_MS = 200;
    public static readonly DEFAULT_MIN_SPEAKER_CONFIDENCE = 0.9;
    public static readonly DEFAULT_MIN_PITCH_HZ = 50;
    public static readonly DEFAULT_MAX_PITCH_HZ = 450;
    public static readonly DEFAULT_MIN_ARTICULATION_RATE = 1.5;
    public static readonly DEFAULT_MAX_ARTICULATION_RATE = 9;
    /** Coverage floor: at least this voiced share of the measured-turn frames... */
    public static readonly DEFAULT_MIN_VOICED_RATIO = 0.4;
    /** ...and at least this share of the retained subject turns measured. */
    public static readonly DEFAULT_MIN_MEASURED_TURN_RATIO = 0.8;
    /** ...and at least this much actually voiced speech in the encounter. */
    public static readonly DEFAULT_MIN_VOICED_MS = 60_000;
    public static readonly DEFAULT_PITCH_BIN_MS = 60_000;
    public static readonly DEFAULT_ARTICULATION_BIN_MS = 300_000;
    public static readonly DEFAULT_MIN_ARTICULATION_SCALE_MAX = 8;
    public static readonly DEFAULT_ARTICULATION_PADDING = 1;
    public static readonly DEFAULT_TRACK_PADDING = 10;
    /** A turn under this phonation time carries no readable register. */
    public static readonly DEFAULT_MIN_REGISTRY_PHONATION_MS = 500;
    /** Pause share at or above which a turn reads fragmented. */
    public static readonly DEFAULT_FRAGMENTED_PAUSE_RATIO = 0.35;
    public static readonly DEFAULT_ACTIVATED_MIN_ARTICULATION_RATE = 5.5;
    public static readonly DEFAULT_ACTIVATED_MIN_PITCH_VARIABILITY_ST = 3.0;
    public static readonly DEFAULT_SLOW_MAX_ARTICULATION_RATE = 3.0;
    public static readonly DEFAULT_SLOW_MAX_PITCH_VARIABILITY_ST = 1.5;
    public static readonly DEFAULT_SLOW_MIN_PAUSE_RATIO = 0.2;
    /** Provisional badge threshold: below this weighted-median periodicity the voice reads breathy or tired. */
    public static readonly DEFAULT_LOW_VOICE_REGULARITY_DB = 8.0;

    public constructor(
        public readonly longPauseMs: number,
        public readonly maxPauseMs: number,
        public readonly minPauseMs: number,
        public readonly minSpeakerConfidence: number,
        public readonly minPitchHz: number,
        public readonly maxPitchHz: number,
        public readonly minArticulationRate: number,
        public readonly maxArticulationRate: number,
        public readonly minVoicedRatio: number,
        public readonly minMeasuredTurnRatio: number,
        public readonly minVoicedMs: number,
        public readonly pitchBinMs: number,
        public readonly articulationBinMs: number,
        public readonly minArticulationScaleMax: number,
        public readonly articulationPadding: number,
        public readonly trackPadding: number,
        public readonly minRegistryPhonationMs: number,
        public readonly fragmentedPauseRatio: number,
        public readonly activatedMinArticulationRate: number,
        public readonly activatedMinPitchVariabilitySt: number,
        public readonly slowMaxArticulationRate: number,
        public readonly slowMaxPitchVariabilitySt: number,
        public readonly slowMinPauseRatio: number,
        public readonly lowVoiceRegularityDb: number,
    ) {
        ProsodyMeasurePolicy.validatePauseThresholds(longPauseMs, maxPauseMs, minPauseMs);
        ProsodyMeasurePolicy.validateConfidenceAndPitch(minSpeakerConfidence, minPitchHz, maxPitchHz);
        ProsodyMeasurePolicy.validateArticulationBounds(minArticulationRate, maxArticulationRate);
        ProsodyMeasurePolicy.validateBinSizes(pitchBinMs, articulationBinMs);
        ProsodyMeasurePolicy.validatePositiveFloors(minVoicedMs, minRegistryPhonationMs);
        ProsodyMeasurePolicy.validatePauseRatios(fragmentedPauseRatio, slowMinPauseRatio);
    }

    public isArticulationInBounds(syllablesPerSecond: number): boolean {
        return (
            syllablesPerSecond >= this.minArticulationRate && syllablesPerSecond <= this.maxArticulationRate
        );
    }

    public isLongPause(durationMs: number): boolean {
        return durationMs > this.longPauseMs && durationMs <= this.maxPauseMs;
    }

    public isPauseOutOfBounds(durationMs: number): boolean {
        return durationMs > this.maxPauseMs;
    }

    public isPitchInBounds(hz: number): boolean {
        return hz >= this.minPitchHz && hz <= this.maxPitchHz;
    }

    public isRealPause(durationMs: number): boolean {
        return durationMs > this.minPauseMs && durationMs <= this.maxPauseMs;
    }

    public static default(): ProsodyMeasurePolicy {
        return new ProsodyMeasurePolicy(
            ProsodyMeasurePolicy.DEFAULT_LONG_PAUSE_MS,
            ProsodyMeasurePolicy.DEFAULT_MAX_PAUSE_MS,
            ProsodyMeasurePolicy.DEFAULT_MIN_PAUSE_MS,
            ProsodyMeasurePolicy.DEFAULT_MIN_SPEAKER_CONFIDENCE,
            ProsodyMeasurePolicy.DEFAULT_MIN_PITCH_HZ,
            ProsodyMeasurePolicy.DEFAULT_MAX_PITCH_HZ,
            ProsodyMeasurePolicy.DEFAULT_MIN_ARTICULATION_RATE,
            ProsodyMeasurePolicy.DEFAULT_MAX_ARTICULATION_RATE,
            ProsodyMeasurePolicy.DEFAULT_MIN_VOICED_RATIO,
            ProsodyMeasurePolicy.DEFAULT_MIN_MEASURED_TURN_RATIO,
            ProsodyMeasurePolicy.DEFAULT_MIN_VOICED_MS,
            ProsodyMeasurePolicy.DEFAULT_PITCH_BIN_MS,
            ProsodyMeasurePolicy.DEFAULT_ARTICULATION_BIN_MS,
            ProsodyMeasurePolicy.DEFAULT_MIN_ARTICULATION_SCALE_MAX,
            ProsodyMeasurePolicy.DEFAULT_ARTICULATION_PADDING,
            ProsodyMeasurePolicy.DEFAULT_TRACK_PADDING,
            ProsodyMeasurePolicy.DEFAULT_MIN_REGISTRY_PHONATION_MS,
            ProsodyMeasurePolicy.DEFAULT_FRAGMENTED_PAUSE_RATIO,
            ProsodyMeasurePolicy.DEFAULT_ACTIVATED_MIN_ARTICULATION_RATE,
            ProsodyMeasurePolicy.DEFAULT_ACTIVATED_MIN_PITCH_VARIABILITY_ST,
            ProsodyMeasurePolicy.DEFAULT_SLOW_MAX_ARTICULATION_RATE,
            ProsodyMeasurePolicy.DEFAULT_SLOW_MAX_PITCH_VARIABILITY_ST,
            ProsodyMeasurePolicy.DEFAULT_SLOW_MIN_PAUSE_RATIO,
            ProsodyMeasurePolicy.DEFAULT_LOW_VOICE_REGULARITY_DB,
        );
    }

    private static validatePauseThresholds(longPauseMs: number, maxPauseMs: number, minPauseMs: number): void {
        if (longPauseMs <= 0 || longPauseMs >= maxPauseMs) {
            throw new PipelineException(
                `ProsodyMeasurePolicy requires a positive long pause below its maximum, got ${longPauseMs} / ${maxPauseMs}`,
            );
        }
        if (minPauseMs < 0 || minPauseMs >= longPauseMs) {
            throw new PipelineException(
                `ProsodyMeasurePolicy requires a non-negative minimum pause below the long pause, got ${minPauseMs}`,
            );
        }
    }

    private static validateConfidenceAndPitch(
        minSpeakerConfidence: number,
        minPitchHz: number,
        maxPitchHz: number,
    ): void {
        if (minSpeakerConfidence <= 0 || minSpeakerConfidence > 1) {
            throw new PipelineException(
                `ProsodyMeasurePolicy requires a speaker confidence floor in (0, 1], got ${minSpeakerConfidence}`,
            );
        }
        if (minPitchHz <= 0 || minPitchHz >= maxPitchHz) {
            throw new PipelineException(
                `ProsodyMeasurePolicy requires a positive pitch bound below its maximum, got ${minPitchHz} / ${maxPitchHz}`,
            );
        }
    }

    private static validateArticulationBounds(minArticulationRate: number, maxArticulationRate: number): void {
        if (minArticulationRate <= 0 || minArticulationRate >= maxArticulationRate) {
            throw new PipelineException(
                `ProsodyMeasurePolicy requires a positive articulation rate bound below its maximum, got ${minArticulationRate} / ${maxArticulationRate}`,
            );
        }
    }

    private static validateBinSizes(pitchBinMs: number, articulationBinMs: number): void {
        if (pitchBinMs <= 0 || articulationBinMs <= 0) {
            throw new PipelineException(
                `ProsodyMeasurePolicy requires positive bin sizes, got ${pitchBinMs} / ${articulationBinMs}`,
            );
        }
    }

    private static validatePositiveFloors(minVoicedMs: number, minRegistryPhonationMs: number): void {
        if (minVoicedMs <= 0) {
            throw new PipelineException(
                `ProsodyMeasurePolicy requires a positive voiced speech floor, got ${minVoicedMs}`,
            );
        }
        if (minRegistryPhonationMs <= 0) {
            throw new PipelineException(
                `ProsodyMeasurePolicy requires a positive registry phonation floor, got ${minRegistryPhonationMs}`,
            );
        }
    }

    private static validatePauseRatios(fragmentedPauseRatio: number, slowMinPauseRatio: number): void {
        if (
            fragmentedPauseRatio < 0 ||
            fragmentedPauseRatio > 1 ||
            slowMinPauseRatio < 0 ||
            slowMinPauseRatio > 1
        ) {
            throw new PipelineException(
                `ProsodyMeasurePolicy requires pause ratios within [0, 1], got ${fragmentedPauseRatio} / ${slowMinPauseRatio}`,
            );
        }
    }

}

Container.register(ProsodyMeasurePolicy, () => ProsodyMeasurePolicy.default());
