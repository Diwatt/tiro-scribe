import { PipelineException } from '@/Exception';
import type { AudioPhraseSplitPointFinder } from './AudioPhraseSplitPointFinder';
import type { CutPhraseBuilder } from './CutPhraseBuilder';
import { AudioPhraseFrame } from './Value/AudioPhraseFrame';
import type { AudioPhraseVoicing } from './AudioPhraseVoicing';
import type { CutPhrase } from './Value/CutPhrase';

/**
 * AudioPhrase - the spoken phrase being assembled: the segments stored through
 * the builder, their voicing and the stream geometry (anchors, durations,
 * segment/sample conversions). A phrase is the speech span between two cut
 * boundaries — bounded by real pauses, or split at its quietest frame when a
 * long phrase outgrows the ASR's frozen input. It opens on the voice onset
 * with its pre-roll padding, grows one VAD segment at a time, and flushing it
 * produces one CutPhrase; closing hands the trailing padding back for the
 * next phrase.
 */
export class AudioPhrase {
    private endSample = 0;

    public constructor(
        private readonly builder: CutPhraseBuilder,
        private readonly voicing: AudioPhraseVoicing,
        private readonly windowSamples: number,
        private readonly sampleRateHz: number,
    ) {
        if (windowSamples <= 0 || sampleRateHz <= 0) {
            throw new PipelineException(
                `AudioPhrase requires a positive frame size and sample rate, got ${windowSamples} / ${sampleRateHz}`,
            );
        }
    }

    public append(segment: Float32Array, speechProbability: number): void {
        const frameStartSample = this.endSample;
        this.endSample += this.windowSamples;
        this.appendFrame(segment, frameStartSample, speechProbability);
    }

    /** Hands the trailing padding segments back for the next run, then clears the run. */
    public closeForNextPhrase(trailingPaddingFrames: number): readonly Float32Array[] {
        const paddingFrames = this.builder.copyTailFrames(trailingPaddingFrames);
        this.reset();

        return paddingFrames;
    }

    /** Cuts the run at the last silence frame minus the trailing padding the
        next run keeps, never past the max run. */
    public cutAtLastSilence(trailingPaddingFrames: number, maxRunMs: number): CutPhrase | null {
        const endSample = Math.min(
            this.endSample - (this.voicing.getNbTrailingSilentFrames() - trailingPaddingFrames) * this.windowSamples,
            this.builder.getFirstStoredStreamSample() + this.toSamples(maxRunMs),
        );

        return this.cutBefore(endSample);
    }

    public flushAll(): CutPhrase | null {
        return this.builder.flushAll(this.voicing.countVoicedThrough(this.builder.getNbStoredFrames()));
    }

    public getDurationMs(): number {
        return this.toMs(this.builder.getNbStoredSamples());
    }

    public getNbTrailingSilentFrames(): number {
        return this.voicing.getNbTrailingSilentFrames();
    }

    public hasClosingGap(): boolean {
        return this.voicing.hasClosingGap();
    }

    public reset(): void {
        this.builder.reset();
        this.voicing.clear();
        this.endSample = 0;
    }

    /** Splits the run at the quietest frame of the energy search tail; the
        voice log tail stays for the continuation run. */
    public splitAtQuietestFrame(splitPoint: AudioPhraseSplitPointFinder): CutPhrase | null {
        const nbFrames = splitPoint.getNbFramesBeforeCut(this.getCandidateFrames());
        const asrInput = this.builder.flushThrough(nbFrames, this.voicing.countVoicedThrough(nbFrames));
        this.voicing.keepFrom(nbFrames);

        return asrInput;
    }

    /** Opens the run at the given segment position, storing the pre-roll padding
        segments ahead of it on the stream clock. */
    public startAt(
        frameStartSample: number,
        preRollFrames: readonly Float32Array[],
        segment: Float32Array,
        speechProbability: number,
    ): void {
        const nbPaddingFrames = preRollFrames.length;
        const runStartSample = frameStartSample - nbPaddingFrames * this.windowSamples;
        for (let index = 0; index < nbPaddingFrames; index += 1) {
            this.builder.store(preRollFrames[index], runStartSample + index * this.windowSamples);
        }
        this.voicing.markPadding(nbPaddingFrames);
        this.endSample = frameStartSample + this.windowSamples;
        this.appendFrame(segment, frameStartSample, speechProbability);
    }

    /** Zips every stored segment with its voice log into the split candidates. */
    private getCandidateFrames(): readonly AudioPhraseFrame[] {
        const storedFrames = this.builder.getStoredFrames();
        const candidates: AudioPhraseFrame[] = [];
        for (let index = 0; index < storedFrames.length; index += 1) {
            candidates.push(new AudioPhraseFrame(storedFrames[index], this.voicing.isVoicedAt(index)));
        }

        return candidates;
    }

    private appendFrame(segment: Float32Array, frameStartSample: number, speechProbability: number): void {
        this.builder.store(segment, frameStartSample);
        this.voicing.appendProbability(speechProbability);
    }

    private cutBefore(endSample: number): CutPhrase | null {
        const nbFrames = Math.max(
            0,
            Math.floor((endSample - this.builder.getFirstStoredStreamSample()) / this.windowSamples),
        );

        return this.builder.flushThrough(nbFrames, this.voicing.countVoicedThrough(nbFrames));
    }

    private toMs(samples: number): number {
        return Math.round((samples / this.sampleRateHz) * 1000);
    }

    private toSamples(ms: number): number {
        return Math.floor((ms / 1000) * this.sampleRateHz);
    }
}
