import { Container } from '@/Core/Container';
import { PipelineException } from '@/Exception';
import { CoverageFloor } from './CoverageFloor';
import { CurveResolution } from './CurveResolution';
import { PauseThreshold } from './PauseThreshold';
import { PhysiologicalBound } from './PhysiologicalBound';
import { RegisterThreshold } from './RegisterThreshold';

/**
 * ProsodyMeasurePolicy - thresholds of the encounter prosody measures: real and
 * long pauses, physiological bounds, confidence and coverage floors, curve
 * resolution and the register cascade. The defaults are the shipped ones; the
 * analyzer reads this injected policy instead of constants of its own.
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
        public readonly pauseThreshold: PauseThreshold,
        public readonly physiologicalBound: PhysiologicalBound,
        public readonly coverageFloor: CoverageFloor,
        public readonly curveResolution: CurveResolution,
        public readonly registerThreshold: RegisterThreshold,
        public readonly lowVoiceRegularityDb: number,
    ) {
        ProsodyMeasurePolicy.validatePauseThresholds(pauseThreshold);
        ProsodyMeasurePolicy.validateConfidenceAndPitch(coverageFloor.minSpeakerConfidence, physiologicalBound);
        ProsodyMeasurePolicy.validateArticulationBounds(physiologicalBound);
        ProsodyMeasurePolicy.validateBinSizes(curveResolution);
        ProsodyMeasurePolicy.validatePositiveFloors(coverageFloor, registerThreshold);
        ProsodyMeasurePolicy.validatePauseRatios(registerThreshold);
    }

    public isArticulationInBounds(syllablesPerSecond: number): boolean {
        return (
            syllablesPerSecond >= this.physiologicalBound.minArticulationRate &&
            syllablesPerSecond <= this.physiologicalBound.maxArticulationRate
        );
    }

    public isLongPause(durationMs: number): boolean {
        return durationMs > this.pauseThreshold.longPauseMs && durationMs <= this.pauseThreshold.maxPauseMs;
    }

    public isPauseOutOfBounds(durationMs: number): boolean {
        return durationMs > this.pauseThreshold.maxPauseMs;
    }

    public isPitchInBounds(hz: number): boolean {
        return hz >= this.physiologicalBound.minPitchHz && hz <= this.physiologicalBound.maxPitchHz;
    }

    public isRealPause(durationMs: number): boolean {
        return durationMs > this.pauseThreshold.minPauseMs && durationMs <= this.pauseThreshold.maxPauseMs;
    }

    public static default(): ProsodyMeasurePolicy {
        return new ProsodyMeasurePolicy(
            new PauseThreshold(
                ProsodyMeasurePolicy.DEFAULT_LONG_PAUSE_MS,
                ProsodyMeasurePolicy.DEFAULT_MAX_PAUSE_MS,
                ProsodyMeasurePolicy.DEFAULT_MIN_PAUSE_MS,
            ),
            new PhysiologicalBound(
                ProsodyMeasurePolicy.DEFAULT_MIN_PITCH_HZ,
                ProsodyMeasurePolicy.DEFAULT_MAX_PITCH_HZ,
                ProsodyMeasurePolicy.DEFAULT_MIN_ARTICULATION_RATE,
                ProsodyMeasurePolicy.DEFAULT_MAX_ARTICULATION_RATE,
            ),
            new CoverageFloor(
                ProsodyMeasurePolicy.DEFAULT_MIN_SPEAKER_CONFIDENCE,
                ProsodyMeasurePolicy.DEFAULT_MIN_VOICED_RATIO,
                ProsodyMeasurePolicy.DEFAULT_MIN_MEASURED_TURN_RATIO,
                ProsodyMeasurePolicy.DEFAULT_MIN_VOICED_MS,
            ),
            new CurveResolution(
                ProsodyMeasurePolicy.DEFAULT_PITCH_BIN_MS,
                ProsodyMeasurePolicy.DEFAULT_ARTICULATION_BIN_MS,
                ProsodyMeasurePolicy.DEFAULT_MIN_ARTICULATION_SCALE_MAX,
                ProsodyMeasurePolicy.DEFAULT_ARTICULATION_PADDING,
                ProsodyMeasurePolicy.DEFAULT_TRACK_PADDING,
            ),
            new RegisterThreshold(
                ProsodyMeasurePolicy.DEFAULT_MIN_REGISTRY_PHONATION_MS,
                ProsodyMeasurePolicy.DEFAULT_FRAGMENTED_PAUSE_RATIO,
                ProsodyMeasurePolicy.DEFAULT_ACTIVATED_MIN_ARTICULATION_RATE,
                ProsodyMeasurePolicy.DEFAULT_ACTIVATED_MIN_PITCH_VARIABILITY_ST,
                ProsodyMeasurePolicy.DEFAULT_SLOW_MAX_ARTICULATION_RATE,
                ProsodyMeasurePolicy.DEFAULT_SLOW_MAX_PITCH_VARIABILITY_ST,
                ProsodyMeasurePolicy.DEFAULT_SLOW_MIN_PAUSE_RATIO,
            ),
            ProsodyMeasurePolicy.DEFAULT_LOW_VOICE_REGULARITY_DB,
        );
    }

    private static validatePauseThresholds(pause: PauseThreshold): void {
        if (pause.longPauseMs <= 0 || pause.longPauseMs >= pause.maxPauseMs) {
            throw new PipelineException(
                `ProsodyMeasurePolicy requires a positive long pause below its maximum, got ${pause.longPauseMs} / ${pause.maxPauseMs}`,
            );
        }
        if (pause.minPauseMs < 0 || pause.minPauseMs >= pause.longPauseMs) {
            throw new PipelineException(
                `ProsodyMeasurePolicy requires a non-negative minimum pause below the long pause, got ${pause.minPauseMs}`,
            );
        }
    }

    private static validateConfidenceAndPitch(minSpeakerConfidence: number, bound: PhysiologicalBound): void {
        if (minSpeakerConfidence <= 0 || minSpeakerConfidence > 1) {
            throw new PipelineException(
                `ProsodyMeasurePolicy requires a speaker confidence floor in (0, 1], got ${minSpeakerConfidence}`,
            );
        }
        if (bound.minPitchHz <= 0 || bound.minPitchHz >= bound.maxPitchHz) {
            throw new PipelineException(
                `ProsodyMeasurePolicy requires a positive pitch bound below its maximum, got ${bound.minPitchHz} / ${bound.maxPitchHz}`,
            );
        }
    }

    private static validateArticulationBounds(bound: PhysiologicalBound): void {
        if (bound.minArticulationRate <= 0 || bound.minArticulationRate >= bound.maxArticulationRate) {
            throw new PipelineException(
                `ProsodyMeasurePolicy requires a positive articulation rate bound below its maximum, got ${bound.minArticulationRate} / ${bound.maxArticulationRate}`,
            );
        }
    }

    private static validateBinSizes(resolution: CurveResolution): void {
        if (resolution.pitchBinMs <= 0 || resolution.articulationBinMs <= 0) {
            throw new PipelineException(
                `ProsodyMeasurePolicy requires positive bin sizes, got ${resolution.pitchBinMs} / ${resolution.articulationBinMs}`,
            );
        }
    }

    private static validatePositiveFloors(floor: CoverageFloor, register: RegisterThreshold): void {
        if (floor.minVoicedMs <= 0) {
            throw new PipelineException(
                `ProsodyMeasurePolicy requires a positive voiced speech floor, got ${floor.minVoicedMs}`,
            );
        }
        if (register.minRegistryPhonationMs <= 0) {
            throw new PipelineException(
                `ProsodyMeasurePolicy requires a positive registry phonation floor, got ${register.minRegistryPhonationMs}`,
            );
        }
    }

    private static validatePauseRatios(register: RegisterThreshold): void {
        if (
            register.fragmentedPauseRatio < 0 ||
            register.fragmentedPauseRatio > 1 ||
            register.slowMinPauseRatio < 0 ||
            register.slowMinPauseRatio > 1
        ) {
            throw new PipelineException(
                `ProsodyMeasurePolicy requires pause ratios within [0, 1], got ${register.fragmentedPauseRatio} / ${register.slowMinPauseRatio}`,
            );
        }
    }
}

Container.register(ProsodyMeasurePolicy, () => ProsodyMeasurePolicy.default());
