import { PipelineException } from '@/Exception';
import type { VadConfig } from '@/InferenceModel/Vad';
import { AudioPhrase } from './AudioPhrase';
import { AudioPhraseSplitPointFinder } from './AudioPhraseSplitPointFinder';
import { CutPhraseBuilder } from './CutPhraseBuilder';
import type { AudioCutterPolicy } from './Value/AudioCutterPolicy';
import { AudioPhraseVoicing } from './AudioPhraseVoicing';
import type { CutPhrase } from './Value/CutPhrase';
import { PreRoll } from './PreRoll';

export enum AudioCutterState {
    WaitingForVoice = 'waiting_for_voice',
    CollectingVoice = 'collecting_voice',
}

/**
 * AudioCutter - V3 spoken phrase state machine (13/11/2026). The VAD never drops
 * audio: it only anchors segment boundaries inside real pauses. The cutter only
 * decides: voice starts, each segment is appended to the open AudioPhrase, and a
 * policy boundary closes the phrase (real pause, energy minimum, stream end).
 * AudioPhrase owns the stored segments, the voice log and the stream
 * geometry; PreRoll owns the padding exchange between runs. Every threshold
 * comes from the injected AudioCutterPolicy. createForVadConfig assembles the full
 * cutting stack from the VAD config.
 */
export class AudioCutter {
    private receivedSamples = 0;
    private state: AudioCutterState = AudioCutterState.WaitingForVoice;

    public constructor(
        private readonly windowSamples: number,
        private readonly policy: AudioCutterPolicy,
        private readonly phrase: AudioPhrase,
        private readonly preRoll: PreRoll,
        private readonly runSplitPoint: AudioPhraseSplitPointFinder,
        private readonly tailPaddingFrames: number | null = null,
    ) {
        if (windowSamples <= 0) {
            throw new PipelineException(`AudioCutter requires a positive frame size, got ${windowSamples}`);
        }
    }

    /**
     * Listen to one VAD segment with its speech probability; returns the phrase
     * input that closes on this segment, null otherwise.
     */
    public cut(segment: Float32Array, speechProbability: number): CutPhrase | null {
        if (segment.length !== this.windowSamples) {
            throw new PipelineException(
                `AudioCutter expects ${this.windowSamples} samples per frame, got ${segment.length}`,
            );
        }

        this.receivedSamples += segment.length;

        if (this.state === AudioCutterState.WaitingForVoice) {
            return this.waitForVoice(segment, speechProbability);
        }

        return this.collectVoice(segment, speechProbability);
    }

    /** Flushes the phrase still open at the end of the stream (including a
     * residual fragment below the minimum segment — it can only be the tail
     * of an energy cut, which rule 5 allows to stand alone). */
    public flushOpenPhrase(): CutPhrase | null {
        return this.phrase.flushAll();
    }

    /** The cutting stack assembled for the VAD segment size of the active config. */
    public static createForVadConfig(config: VadConfig, policy: AudioCutterPolicy): AudioCutter {
        const frameMs = (config.windowSamples / config.sampleRateHz) * 1000;
        const tailPaddingFrames = Math.floor(policy.tailPaddingMs / frameMs);

        return new AudioCutter(
            config.windowSamples,
            policy,
            new AudioPhrase(
                new CutPhraseBuilder(config.windowSamples, config.sampleRateHz),
                new AudioPhraseVoicing(policy, config.sampleRateHz, config.windowSamples),
                config.windowSamples,
                config.sampleRateHz,
            ),
            new PreRoll(policy, config.sampleRateHz, config.windowSamples),
            new AudioPhraseSplitPointFinder(policy, config.sampleRateHz, config.windowSamples),
            tailPaddingFrames,
        );
    }

    public reset(): void {
        this.phrase.reset();
        this.preRoll.clear();
        this.receivedSamples = 0;
        this.state = AudioCutterState.WaitingForVoice;
    }

    private waitForVoice(segment: Float32Array, speechProbability: number): CutPhrase | null {
        if (speechProbability < this.policy.voicedThreshold) {
            this.preRoll.addFrame(segment);

            return null;
        }

        const paddingFrames = this.preRoll.takeStoredFrames();
        this.phrase.startAt(this.receivedSamples - this.windowSamples, paddingFrames, segment, speechProbability);
        this.state = AudioCutterState.CollectingVoice;

        return null;
    }

    private collectVoice(segment: Float32Array, speechProbability: number): CutPhrase | null {
        this.phrase.append(segment, speechProbability);

        return this.cutWhenBoundaryReached();
    }

    /** Cuts the phrase as soon as a real pause closes a large-enough spoken phrase,
        or splits it at the quietest frame once the policy max phrase is full. */
    private cutWhenBoundaryReached(): CutPhrase | null {
        const runMs = this.phrase.getDurationMs();
        const hasClosingGap = this.phrase.hasClosingGap();
        if (runMs >= this.policy.maxRunMs) {
            return hasClosingGap ? this.cutAtSilence() : this.cutAtEnergyMinimum();
        }

        return hasClosingGap && runMs >= this.policy.minRunMs ? this.cutAtSilence() : null;
    }

    private cutAtSilence(): CutPhrase | null {
        const trailingSilentFrames = this.phrase.getNbTrailingSilentFrames();
        const tailPaddingFrames = this.getTailPaddingFramesOf(trailingSilentFrames);
        const asrInput = this.phrase.cutAtLastSilence(tailPaddingFrames, this.policy.maxRunMs);
        this.closeRun();

        return asrInput;
    }

    private cutAtEnergyMinimum(): CutPhrase | null {
        return this.phrase.splitAtQuietestFrame(this.runSplitPoint);
    }

    private getTailPaddingFramesOf(trailingSilentFrames: number): number {
        const requestedTailFrames = this.tailPaddingFrames ?? this.preRoll.capacity;

        return Math.min(requestedTailFrames, Math.max(0, trailingSilentFrames - this.preRoll.capacity));
    }

    private closeRun(): void {
        this.preRoll.replaceFrames(this.phrase.closeForNextPhrase(this.preRoll.capacity));
        this.state = AudioCutterState.WaitingForVoice;
    }
}
