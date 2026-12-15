import { Container } from '@/Core/Container';
import { PipelineException } from '@/Exception';

/**
 * ProsodyMeasurePolicy - the thresholds of the encounter prosody measures: the
 * long pause and the physiological bounds quality control rejects outside, the
 * speaker confidence floor, the voiced coverage floor and the resolution of the
 * three curves. The defaults are the shipped ones (the long pause matches the
 * UI's "Pauses > 2 s"); the analyzer holds the injected policy instead of
 * constants of its own.
 */
export class ProsodyMeasurePolicy {
    public static readonly DEFAULT_LONG_PAUSE_MS = 2_000;
    /** A silence longer than this is a measurement gap, not a pause. */
    public static readonly DEFAULT_MAX_PAUSE_MS = 30_000;
    public static readonly DEFAULT_MIN_SPEAKER_CONFIDENCE = 0.9;
    public static readonly DEFAULT_MIN_PITCH_HZ = 50;
    public static readonly DEFAULT_MAX_PITCH_HZ = 450;
    public static readonly DEFAULT_MIN_PACE_WPM = 30;
    public static readonly DEFAULT_MAX_PACE_WPM = 300;
    /** Coverage floor: at least this voiced share on the measured turns... */
    public static readonly DEFAULT_MIN_VOICED_RATIO = 0.6;
    /** ...and at least this share of the retained subject turns measured. */
    public static readonly DEFAULT_MIN_MEASURED_TURN_RATIO = 0.8;
    public static readonly DEFAULT_PITCH_BIN_MS = 60_000;
    public static readonly DEFAULT_PACE_BIN_MS = 300_000;
    public static readonly DEFAULT_MIN_PACE_SCALE_MAX = 120;
    public static readonly DEFAULT_TRACK_PADDING = 10;

    public constructor(
        public readonly longPauseMs: number,
        public readonly maxPauseMs: number,
        public readonly minSpeakerConfidence: number,
        public readonly minPitchHz: number,
        public readonly maxPitchHz: number,
        public readonly minPaceWpm: number,
        public readonly maxPaceWpm: number,
        public readonly minVoicedRatio: number,
        public readonly minMeasuredTurnRatio: number,
        public readonly pitchBinMs: number,
        public readonly paceBinMs: number,
        public readonly minPaceScaleMax: number,
        public readonly trackPadding: number,
    ) {
        if (longPauseMs <= 0 || longPauseMs >= maxPauseMs) {
            throw new PipelineException(
                `ProsodyMeasurePolicy requires a positive long pause below its maximum, got ${longPauseMs} / ${maxPauseMs}`,
            );
        }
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
        if (minPaceWpm <= 0 || minPaceWpm >= maxPaceWpm) {
            throw new PipelineException(
                `ProsodyMeasurePolicy requires a positive pace bound below its maximum, got ${minPaceWpm} / ${maxPaceWpm}`,
            );
        }
        if (pitchBinMs <= 0 || paceBinMs <= 0) {
            throw new PipelineException(
                `ProsodyMeasurePolicy requires positive bin sizes, got ${pitchBinMs} / ${paceBinMs}`,
            );
        }
    }

    public isLongPause(durationMs: number): boolean {
        return durationMs > this.longPauseMs && durationMs <= this.maxPauseMs;
    }

    public isPaceInBounds(wordsPerMinute: number): boolean {
        return wordsPerMinute >= this.minPaceWpm && wordsPerMinute <= this.maxPaceWpm;
    }

    public isPauseOutOfBounds(durationMs: number): boolean {
        return durationMs > this.maxPauseMs;
    }

    public isPitchInBounds(hz: number): boolean {
        return hz >= this.minPitchHz && hz <= this.maxPitchHz;
    }

    public static default(): ProsodyMeasurePolicy {
        return new ProsodyMeasurePolicy(
            ProsodyMeasurePolicy.DEFAULT_LONG_PAUSE_MS,
            ProsodyMeasurePolicy.DEFAULT_MAX_PAUSE_MS,
            ProsodyMeasurePolicy.DEFAULT_MIN_SPEAKER_CONFIDENCE,
            ProsodyMeasurePolicy.DEFAULT_MIN_PITCH_HZ,
            ProsodyMeasurePolicy.DEFAULT_MAX_PITCH_HZ,
            ProsodyMeasurePolicy.DEFAULT_MIN_PACE_WPM,
            ProsodyMeasurePolicy.DEFAULT_MAX_PACE_WPM,
            ProsodyMeasurePolicy.DEFAULT_MIN_VOICED_RATIO,
            ProsodyMeasurePolicy.DEFAULT_MIN_MEASURED_TURN_RATIO,
            ProsodyMeasurePolicy.DEFAULT_PITCH_BIN_MS,
            ProsodyMeasurePolicy.DEFAULT_PACE_BIN_MS,
            ProsodyMeasurePolicy.DEFAULT_MIN_PACE_SCALE_MAX,
            ProsodyMeasurePolicy.DEFAULT_TRACK_PADDING,
        );
    }
}

Container.register(ProsodyMeasurePolicy, () => ProsodyMeasurePolicy.default());
