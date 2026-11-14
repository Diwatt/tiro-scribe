import { PipelineException } from '@/Exception';
import { SpeechTurn } from '@/Entity';
import { v4 as uuidv4 } from 'uuid';
import type { AudioSegment } from './AudioSegment';

/**
 * AsrRunInput - the audio handed to a single ASR run: one contiguous slice of
 * the stream of up to 30 s (the frozen Whisper window), internal short
 * silences included. It is covered by a single AudioSegment at input offset 0,
 * so tokens map back to stream time through absoluteMsAt with a constant
 * offset anchored on the segment.
 */
export class AsrRunInput {
    private constructor(
        public readonly startMs: number,
        public readonly endMs: number,
        private readonly sampleRateHz: number,
        private readonly segments: readonly AudioSegment[],
        private readonly samples: Float32Array,
    ) {}

    /** Absolute stream time of a token emitted at the given input time offset. */
    public absoluteMsAt(inputOffsetMs: number): number {
        const offsetSample = Math.round((inputOffsetMs / 1000) * this.sampleRateHz);
        const segment = this.findSegmentAt(offsetSample);
        const relativeSample = Math.max(0, offsetSample - segment.offsetInInput);
        const absoluteSample = Math.min(segment.getStreamEndSample(), segment.streamStartSample + relativeSample);

        return (absoluteSample / this.sampleRateHz) * 1000;
    }

    /** Assigns each ASR token id to the segment holding it: the token's
        encoder frame maps to stream time through the input geometry
        (encoderFrameMs is the active ASR's frame duration). */
    public bucketTokenIdsPerSegment(
        tokenIds: readonly number[],
        frameIndexes: readonly number[],
        encoderFrameMs: number,
    ): number[][] {
        const segmentBuckets = this.segments.map((): number[] => []);
        tokenIds.forEach((tokenId, tokenIndex) => {
            const frameMs = frameIndexes[tokenIndex] * encoderFrameMs;
            segmentBuckets[this.segmentIndexAt(this.absoluteMsAt(frameMs))].push(tokenId);
        });

        return segmentBuckets;
    }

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

    /** Index of the segment holding the given absolute time, clamped to the outermost segments. */
    public segmentIndexAt(absoluteMs: number): number {
        let index = this.segments.length - 1;
        for (let segmentIndex = 0; segmentIndex < this.segments.length; segmentIndex += 1) {
            if (absoluteMs < this.segments[segmentIndex].endMs) {
                index = segmentIndex;
                break;
            }
        }

        return index;
    }

    /** Builds one SpeechTurn per segment from the decoded segment texts; turns leave
        unattributed — the diarization pass owns speakerLabel and speakerConfidence. */
    public toSpeechTurns(
        segmentTexts: readonly string[],
        confidence: number,
        languageTag: string | null,
    ): SpeechTurn[] {
        return this.segments.map(
            (segment, segmentIndex) =>
                new SpeechTurn(
                    uuidv4(),
                    segment.startMs,
                    segment.endMs,
                    segmentTexts[segmentIndex],
                    SpeechTurn.UNATTRIBUTED_SPEAKER_LABEL,
                    confidence,
                    languageTag,
                ),
        );
    }

    private findSegmentAt(offsetSample: number): AudioSegment {
        let candidate = this.segments[this.segments.length - 1];
        for (const segment of this.segments) {
            candidate = segment;
            if (offsetSample < segment.getEndInInput()) {
                break;
            }
        }

        return candidate;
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
