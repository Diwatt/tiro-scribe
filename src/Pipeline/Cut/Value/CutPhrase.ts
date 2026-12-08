import { PipelineException } from '@/Exception';
import type { AudioSegment } from './AudioSegment';

/**
 * CutPhrase - the audio handed to a single ASR run: one contiguous slice of
 * the stream of up to 30 s (the frozen ASR segment), internal short silences
 * included. Its AudioSegments carry the stream bounds the diarization replay
 * embeds per voice job. voicedMs is the speech the VAD actually heard inside
 * the slice (frames at or above the silence threshold), padding excluded -
 * the reliability gate of the diarization split.
 */
export class CutPhrase {
    private constructor(
        public readonly startMs: number,
        public readonly endMs: number,
        public readonly voicedMs: number,
        private readonly sampleRateHz: number,
        private readonly segments: readonly AudioSegment[],
        private readonly samples: Float32Array,
    ) {}

    public static create(
        sampleRateHz: number,
        startMs: number,
        endMs: number,
        segments: readonly AudioSegment[],
        samples: Float32Array,
        voicedMs: number,
    ): CutPhrase {
        if (segments.length === 0) {
            throw new PipelineException(`CutPhrase requires at least one segment (got 0)`);
        }

        let storedNbSamples = 0;
        for (const segment of segments) {
            if (segment.offsetInInput !== storedNbSamples) {
                throw new PipelineException(
                    `CutPhrase segments must tile the stored samples contiguously (got offset ${segment.offsetInInput}, expected ${storedNbSamples})`,
                );
            }
            storedNbSamples += segment.nbSamples;
        }
        if (storedNbSamples !== samples.length) {
            throw new PipelineException(
                `CutPhrase segments must account for every stored sample (stored ${storedNbSamples}, samples ${samples.length})`,
            );
        }

        return new CutPhrase(startMs, endMs, voicedMs, sampleRateHz, segments, samples);
    }

    public getSampleRateHz(): number {
        return this.sampleRateHz;
    }

    public getSamples(): Float32Array {
        return this.samples;
    }

    public getSegments(): readonly AudioSegment[] {
        return this.segments;
    }
}
