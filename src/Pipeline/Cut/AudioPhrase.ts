import { PipelineException } from '@/Exception';
import type { AsrRunInput } from './AsrRunInput';
import type { AsrRunInputBuilder } from './AsrRunInputBuilder';
import type { AudioPhraseSplitPoint } from './AudioPhraseSplitPoint';
import type { AudioPhraseVoiceLog } from './AudioPhraseVoiceLog';
import { AudioPhraseWindow } from './AudioPhraseWindow';

/**
 * AudioPhrase - the spoken phrase being assembled: the windows stored through
 * the builder, their voice log and the stream geometry (anchors, durations,
 * window/sample conversions). A phrase is the speech span between two cut
 * boundaries — bounded by real pauses, or split at its quietest frame when a
 * long phrase outgrows the ASR's frozen input. It opens on the voice onset
 * with its pre-roll padding, grows one VAD window at a time, and flushing it
 * produces one AsrRunInput; closing hands the trailing padding back for the
 * next phrase.
 */
export class AudioPhrase {
    private endSample = 0;

    public constructor(
        private readonly builder: AsrRunInputBuilder,
        private readonly voiceLog: AudioPhraseVoiceLog,
        private readonly windowSamples: number,
        private readonly sampleRateHz: number,
    ) {
        if (windowSamples <= 0 || sampleRateHz <= 0) {
            throw new PipelineException(
                `AudioPhrase requires a positive window size and sample rate, got ${windowSamples} / ${sampleRateHz}`,
            );
        }
    }

    public append(window: Float32Array, speechProbability: number): void {
        const windowStartSample = this.endSample;
        this.endSample += this.windowSamples;
        this.appendWindow(window, windowStartSample, speechProbability);
    }

    /** Hands the trailing padding windows back for the next run, then clears the run. */
    public closeForNextRun(trailingPaddingWindows: number): readonly Float32Array[] {
        const paddingWindows = this.builder.copyTailWindows(trailingPaddingWindows);
        this.reset();

        return paddingWindows;
    }

    /** Cuts the run at the last silence frame minus the trailing padding the
        next run keeps, never past the max run. */
    public cutAtLastSilence(trailingPaddingWindows: number, maxRunMs: number): AsrRunInput | null {
        const endSample = Math.min(
            this.endSample - (this.voiceLog.getNbTrailingSilentWindows() - trailingPaddingWindows) * this.windowSamples,
            this.builder.getFirstStoredStreamSample() + this.toSamples(maxRunMs),
        );

        return this.cutBefore(endSample);
    }

    public flushAll(): AsrRunInput | null {
        return this.builder.flushAll();
    }

    public getDurationMs(): number {
        return this.toMs(this.builder.getNbStoredSamples());
    }

    public hasClosingGap(): boolean {
        return this.voiceLog.hasClosingGap();
    }

    public reset(): void {
        this.builder.reset();
        this.voiceLog.clear();
        this.endSample = 0;
    }

    /** Splits the run at the quietest frame of the energy search tail; the
        voice log tail stays for the continuation run. */
    public splitAtQuietestFrame(splitPoint: AudioPhraseSplitPoint): AsrRunInput | null {
        const nbWindows = splitPoint.getNbWindowsBeforeCut(this.getCandidateWindows());
        const asrInput = this.builder.flushThrough(nbWindows);
        this.voiceLog.keepFrom(nbWindows);

        return asrInput;
    }

    /** Opens the run at the given window position, storing the pre-roll padding
        windows ahead of it on the stream clock. */
    public startAt(
        windowStartSample: number,
        preRollWindows: readonly Float32Array[],
        window: Float32Array,
        speechProbability: number,
    ): void {
        const nbPaddingWindows = preRollWindows.length;
        const runStartSample = windowStartSample - nbPaddingWindows * this.windowSamples;
        for (let index = 0; index < nbPaddingWindows; index += 1) {
            this.builder.store(preRollWindows[index], runStartSample + index * this.windowSamples);
        }
        this.voiceLog.markPadding(nbPaddingWindows);
        this.endSample = windowStartSample + this.windowSamples;
        this.appendWindow(window, windowStartSample, speechProbability);
    }

    /** Zips every stored window with its voice log into the split candidates. */
    private getCandidateWindows(): readonly AudioPhraseWindow[] {
        const storedWindows = this.builder.getStoredWindows();
        const candidates: AudioPhraseWindow[] = [];
        for (let index = 0; index < storedWindows.length; index += 1) {
            candidates.push(new AudioPhraseWindow(storedWindows[index], this.voiceLog.isVoicedAt(index)));
        }

        return candidates;
    }

    private appendWindow(window: Float32Array, windowStartSample: number, speechProbability: number): void {
        this.builder.store(window, windowStartSample);
        this.voiceLog.appendProbability(speechProbability);
    }

    private cutBefore(endSample: number): AsrRunInput | null {
        const nbWindows = Math.max(
            0,
            Math.floor((endSample - this.builder.getFirstStoredStreamSample()) / this.windowSamples),
        );

        return this.builder.flushThrough(nbWindows);
    }

    private toMs(samples: number): number {
        return Math.round((samples / this.sampleRateHz) * 1000);
    }

    private toSamples(ms: number): number {
        return Math.floor((ms / 1000) * this.sampleRateHz);
    }
}
