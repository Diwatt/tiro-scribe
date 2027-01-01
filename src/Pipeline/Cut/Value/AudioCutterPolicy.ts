import { PipelineException } from '@/Exception';
import { AudioCutterTuning } from './AudioCutterTuning';
import { VoicingThreshold } from './VoicingThreshold';

/**
 * AudioCutterPolicy - thresholds of the v3 spoken phrase policy, all durations
 * in milliseconds so the policy stays independent from the VAD segment size.
 * maxRunMs is a property of the active ASR (its frozen encoder input).
 */
export class AudioCutterPolicy {
    public static readonly DEFAULT_VOICED_THRESHOLD = 0.5;
    public static readonly DEFAULT_SILENCE_THRESHOLD = 0.35;
    public static readonly DEFAULT_PADDING_MS = 200;
    public static readonly DEFAULT_SPEECH_GAP_MS = 500;
    public static readonly DEFAULT_MIN_RUN_MS = 5000;
    public static readonly DEFAULT_ENERGY_SEARCH_MS = 5000;
    public static readonly DEFAULT_MIN_CUT_TAIL_MS = 1000;
    public static readonly DEFAULT_VOICED_ENERGY_PENALTY = 1;
    public static readonly DEFAULT_MICRO_PAUSE_MIN_FRAMES = 0;
    /** Diarization pass: phrases stay short so CAM++ voiceprints never mix
     * voices; 2500 ms keeps both centroids apart. */
    public static readonly DIARIZATION_MAX_RUN_MS = 2500;
    public static readonly DIARIZATION_MIN_RUN_MS = 1500;

    public constructor(
        public readonly maxRunMs: number,
        public readonly minRunMs: number,
        public readonly paddingMs: number,
        public readonly speechGapMs: number,
        public readonly minCutTailMs: number,
        public readonly tuning: AudioCutterTuning,
        public readonly voicing: VoicingThreshold,
    ) {
        if (minRunMs <= 0) {
            throw new PipelineException(`AudioCutterPolicy requires a positive minRunMs, got ${minRunMs}`);
        }
        if (maxRunMs <= minRunMs) {
            throw new PipelineException(
                `AudioCutterPolicy requires maxRunMs > minRunMs, got ${maxRunMs} / ${minRunMs}`,
            );
        }
        if (speechGapMs <= 0) {
            throw new PipelineException(`AudioCutterPolicy requires a positive speechGapMs, got ${speechGapMs}`);
        }
        if (voicing.silenceThreshold > voicing.voicedThreshold) {
            throw new PipelineException(
                `AudioCutterPolicy requires silenceThreshold <= voicedThreshold, got ${voicing.silenceThreshold} / ${voicing.voicedThreshold}`,
            );
        }
        if (tuning.tailPaddingMs < 0) {
            throw new PipelineException(
                `AudioCutterPolicy requires a non-negative tailPaddingMs, got ${tuning.tailPaddingMs}`,
            );
        }
        if (tuning.microPauseMinFrames < 0) {
            throw new PipelineException(
                `AudioCutterPolicy requires a non-negative microPauseMinFrames, got ${tuning.microPauseMinFrames}`,
            );
        }
    }

    /** The validated v3 defaults, scaled to the input segment of the active ASR. */
    public static createForAsr(maxRunMs: number, tuning: AudioCutterTuning | null = null): AudioCutterPolicy {
        const effectiveTuning =
            tuning ??
            new AudioCutterTuning(
                AudioCutterPolicy.DEFAULT_ENERGY_SEARCH_MS,
                AudioCutterPolicy.DEFAULT_MICRO_PAUSE_MIN_FRAMES,
                AudioCutterPolicy.DEFAULT_PADDING_MS,
            );

        return new AudioCutterPolicy(
            maxRunMs,
            AudioCutterPolicy.DEFAULT_MIN_RUN_MS,
            AudioCutterPolicy.DEFAULT_PADDING_MS,
            AudioCutterPolicy.DEFAULT_SPEECH_GAP_MS,
            AudioCutterPolicy.DEFAULT_MIN_CUT_TAIL_MS,
            effectiveTuning,
            AudioCutterPolicy.defaultVoicing(),
        );
    }

    /** The diarization pass cut: same pause/hysteresis semantics, phrases capped
     * at a few seconds so a voiceprint never spans two voices. */
    public static createForDiarization(): AudioCutterPolicy {
        return new AudioCutterPolicy(
            AudioCutterPolicy.DIARIZATION_MAX_RUN_MS,
            AudioCutterPolicy.DIARIZATION_MIN_RUN_MS,
            AudioCutterPolicy.DEFAULT_PADDING_MS,
            AudioCutterPolicy.DEFAULT_SPEECH_GAP_MS,
            AudioCutterPolicy.DEFAULT_MIN_CUT_TAIL_MS,
            new AudioCutterTuning(
                AudioCutterPolicy.DEFAULT_ENERGY_SEARCH_MS,
                AudioCutterPolicy.DEFAULT_MICRO_PAUSE_MIN_FRAMES,
                AudioCutterPolicy.DEFAULT_PADDING_MS,
            ),
            AudioCutterPolicy.defaultVoicing(),
        );
    }

    /** Ranks candidate cut frames for the energy split: a non-voiced frame
     * beats any voiced frame at equal loudness. */
    public getFrameScore(rootMeanSquare: number, isVoiced: boolean): number {
        return rootMeanSquare + (isVoiced ? this.voicing.voicedEnergyPenalty : 0);
    }

    private static defaultVoicing(): VoicingThreshold {
        return new VoicingThreshold(
            AudioCutterPolicy.DEFAULT_VOICED_THRESHOLD,
            AudioCutterPolicy.DEFAULT_SILENCE_THRESHOLD,
            AudioCutterPolicy.DEFAULT_VOICED_ENERGY_PENALTY,
        );
    }
}
