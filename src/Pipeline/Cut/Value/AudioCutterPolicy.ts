import { PipelineException } from '@/Exception';
import { AudioCutterTuning } from './AudioCutterTuning';

/**
 * AudioCutterPolicy - thresholds of the v3 spoken phrase policy, all durations in
 * milliseconds so the policy stays independent from the VAD segment size.
 * maxRunMs is a property of the active ASR (its frozen encoder input:
 * 30000 for Whisper turbo); the other values are the
 * cutting defaults validated on the podcast fixture. speechGapMs is the
 * minimum silent gap that closes a spoken phrase. Build it through createForAsr() with
 * the capability constant of the active model.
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
     * voices. Offline bench 01/12/2026 (podcast_16k.wav against pyannote 3.1,
     * fixtures-local/gate_check.py): at 5000 ms the long phrases mix the two
     * voices and the patient voice drops out of the split - 2500 ms keeps both
     * centroids apart. */
    public static readonly DIARIZATION_MAX_RUN_MS = 2500;
    public static readonly DIARIZATION_MIN_RUN_MS = 1500;

    public constructor(
        public readonly maxRunMs: number,
        public readonly minRunMs: number,
        public readonly paddingMs: number,
        public readonly speechGapMs: number,
        public readonly energySearchMs: number,
        public readonly minCutTailMs: number,
        public readonly voicedThreshold: number,
        public readonly silenceThreshold: number,
        public readonly voicedEnergyPenalty: number,
        public readonly tailPaddingMs: number = paddingMs,
        public readonly microPauseMinFrames: number = AudioCutterPolicy.DEFAULT_MICRO_PAUSE_MIN_FRAMES,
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
        if (silenceThreshold > voicedThreshold) {
            throw new PipelineException(
                `AudioCutterPolicy requires silenceThreshold <= voicedThreshold, got ${silenceThreshold} / ${voicedThreshold}`,
            );
        }
        if (tailPaddingMs < 0) {
            throw new PipelineException(`AudioCutterPolicy requires a non-negative tailPaddingMs, got ${tailPaddingMs}`);
        }
        if (microPauseMinFrames < 0) {
            throw new PipelineException(
                `AudioCutterPolicy requires a non-negative microPauseMinFrames, got ${microPauseMinFrames}`,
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
            effectiveTuning.energySearchMs,
            AudioCutterPolicy.DEFAULT_MIN_CUT_TAIL_MS,
            AudioCutterPolicy.DEFAULT_VOICED_THRESHOLD,
            AudioCutterPolicy.DEFAULT_SILENCE_THRESHOLD,
            AudioCutterPolicy.DEFAULT_VOICED_ENERGY_PENALTY,
            effectiveTuning.tailPaddingMs,
            effectiveTuning.microPauseMinFrames,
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
            AudioCutterPolicy.DEFAULT_ENERGY_SEARCH_MS,
            AudioCutterPolicy.DEFAULT_MIN_CUT_TAIL_MS,
            AudioCutterPolicy.DEFAULT_VOICED_THRESHOLD,
            AudioCutterPolicy.DEFAULT_SILENCE_THRESHOLD,
            AudioCutterPolicy.DEFAULT_VOICED_ENERGY_PENALTY,
        );
    }

    /** Ranks candidate cut frames for the energy split: a non-voiced frame
     * beats any voiced frame at equal loudness. */
    public getFrameScore(rootMeanSquare: number, isVoiced: boolean): number {
        return rootMeanSquare + (isVoiced ? this.voicedEnergyPenalty : 0);
    }
}
