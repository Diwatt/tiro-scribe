import { PipelineException } from '@/Exception';
import type { VadConfig } from '@/InferenceModel/Model';
import type { AsrRunInput } from './AsrRunInput';
import { AsrRunInputBuilder } from './AsrRunInputBuilder';
import type { AudioCutterPolicy } from './AudioCutterPolicy';
import { AudioPhrase } from './AudioPhrase';
import { AudioPhraseSplitPoint } from './AudioPhraseSplitPoint';
import { AudioPhraseVoiceLog } from './AudioPhraseVoiceLog';
import { PreRoll } from './PreRoll';

export enum AudioCutterState {
    WaitingForVoice = 'waiting_for_voice',
    CollectingVoice = 'collecting_voice',
}

/**
 * AudioCutter - V3 spoken phrase state machine (13/11/2026). The VAD never drops
 * audio: it only anchors window boundaries inside real pauses. The cutter only
 * decides: voice starts, each window is appended to the open AudioPhrase, and a
 * policy boundary closes the phrase (real pause, energy minimum, stream end).
 * AudioPhrase owns the stored windows, the voice log and the stream
 * geometry; PreRoll owns the padding exchange between runs. Every threshold
 * comes from the injected AudioCutterPolicy. forVadConfig assembles the full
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
        private readonly runSplitPoint: AudioPhraseSplitPoint,
    ) {
        if (windowSamples <= 0) {
            throw new PipelineException(`AudioCutter requires a positive window size, got ${windowSamples}`);
        }
    }

    /**
     * Listen to one VAD window with its speech probability; returns the phrase
     * input that closes on this window, null otherwise.
     */
    public cut(window: Float32Array, speechProbability: number): AsrRunInput | null {
        if (window.length !== this.windowSamples) {
            throw new PipelineException(
                `AudioCutter expects ${this.windowSamples} samples per window, got ${window.length}`,
            );
        }

        this.receivedSamples += window.length;

        if (this.state === AudioCutterState.WaitingForVoice) {
            return this.waitForVoice(window, speechProbability);
        }

        return this.collectVoice(window, speechProbability);
    }

    /**
     * End of the stream: returns whatever spoken phrase is still open (including
     * a residual fragment below the minimum window — it can only be the tail
     * of an energy cut, which rule 5 allows to stand alone).
     */
    public endOfStream(): AsrRunInput | null {
        return this.phrase.flushAll();
    }

    /** The cutting stack assembled for the VAD window size of the active config. */
    public static forVadConfig(config: VadConfig, policy: AudioCutterPolicy): AudioCutter {
        return new AudioCutter(
            config.windowSamples,
            policy,
            new AudioPhrase(
                new AsrRunInputBuilder(config.windowSamples, config.sampleRateHz),
                new AudioPhraseVoiceLog(policy, config.sampleRateHz, config.windowSamples),
                config.windowSamples,
                config.sampleRateHz,
            ),
            new PreRoll(policy, config.sampleRateHz, config.windowSamples),
            new AudioPhraseSplitPoint(policy, config.sampleRateHz, config.windowSamples),
        );
    }

    public reset(): void {
        this.phrase.reset();
        this.preRoll.clear();
        this.receivedSamples = 0;
        this.state = AudioCutterState.WaitingForVoice;
    }

    private waitForVoice(window: Float32Array, speechProbability: number): AsrRunInput | null {
        if (speechProbability < this.policy.voicedThreshold) {
            this.preRoll.addWindow(window);

            return null;
        }

        const paddingWindows = this.preRoll.drainWindows();
        this.phrase.startAt(this.receivedSamples - this.windowSamples, paddingWindows, window, speechProbability);
        this.state = AudioCutterState.CollectingVoice;

        return null;
    }

    private collectVoice(window: Float32Array, speechProbability: number): AsrRunInput | null {
        this.phrase.append(window, speechProbability);

        return this.cutWhenBoundaryReached();
    }

    /** Cuts the phrase as soon as a real pause closes a large-enough spoken phrase,
        or splits it at the quietest frame once the policy max phrase is full. */
    private cutWhenBoundaryReached(): AsrRunInput | null {
        const runMs = this.phrase.getDurationMs();
        const hasClosingGap = this.phrase.hasClosingGap();
        if (runMs >= this.policy.maxRunMs) {
            return hasClosingGap ? this.cutAtSilence() : this.cutAtEnergyMinimum();
        }

        return hasClosingGap && runMs >= this.policy.minRunMs ? this.cutAtSilence() : null;
    }

    private cutAtSilence(): AsrRunInput | null {
        const asrInput = this.phrase.cutAtLastSilence(this.preRoll.capacity, this.policy.maxRunMs);
        this.closeRun();

        return asrInput;
    }

    private cutAtEnergyMinimum(): AsrRunInput | null {
        return this.phrase.splitAtQuietestFrame(this.runSplitPoint);
    }

    private closeRun(): void {
        this.preRoll.replaceWindows(this.phrase.closeForNextRun(this.preRoll.capacity));
        this.state = AudioCutterState.WaitingForVoice;
    }
}
