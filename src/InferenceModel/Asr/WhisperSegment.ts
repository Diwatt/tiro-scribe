import { AsrException } from '@/Exception';

/**
 * WhisperSegment – One dated segment of a Whisper free-decoding run: text
 * bounded by two timestamp tokens, relative to the decoded 30 s window (the
 * stream offset belongs to the pipeline). The unit the pipeline maps to
 * DatedText for the diarization majority vote.
 */
export class WhisperSegment {
    public constructor(
        public readonly startMs: number,
        public readonly endMs: number,
        public readonly text: string,
    ) {}

    public static create(startMs: number, endMs: number, text: string): WhisperSegment {
        if (startMs < 0 || endMs < startMs) {
            throw new AsrException(`WhisperSegment requires 0 <= startMs <= endMs, got ${startMs} / ${endMs}`);
        }

        return new WhisperSegment(startMs, endMs, text);
    }
}
