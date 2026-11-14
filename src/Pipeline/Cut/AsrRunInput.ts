import { PipelineException } from '@/Exception';
import type { AudioSegment } from './AudioSegment';

/**
 * AsrRunInput - the audio handed to a single ASR run: one contiguous slice of
 * the stream of up to 30 s (the frozen ASR window), internal short silences
 * included. Its AudioSegments carry the stream bounds the diarization replay
 * embeds per voice unit.
 */
export class AsrRunInput {
    private constructor(
        public readonly startMs: number,
        public readonly endMs: number,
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
    ): AsrRunInput {
        if (segments.length === 0) {
            throw new PipelineException(`AsrRunInput requires at least one segment (got 0)`);
        }

        const storedNbSamples = AsrRunInput.validateSegments(segments);
        if (storedNbSamples !== samples.length) {
            throw new PipelineException(
                `AsrRunInput segments must account for every stored sample (stored ${storedNbSamples}, samples ${samples.length})`,
            );
        }

        return new AsrRunInput(startMs, endMs, sampleRateHz, segments, samples);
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

    /** Checks the segments tile the stored samples contiguously; returns their total sample count. */
    private static validateSegments(segments: readonly AudioSegment[]): number {
        let endInInput = 0;
        for (const segment of segments) {
            if (segment.offsetInInput !== endInInput) {
                throw new PipelineException(
                    `AsrRunInput segments must tile the stored samples contiguously (got offset ${segment.offsetInInput}, expected ${endInInput})`,
                );
            }
            endInInput += segment.nbSamples;
        }

        return endInInput;
    }
}
