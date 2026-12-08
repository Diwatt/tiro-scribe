import type { AsrTranscription, SpeechSegment } from '@/InferenceModel/Asr';

/** Transcript, decoder counters and timings of one segment of the Whisper free-decode benchmark. */
export class WhisperFreeDecodeSegmentResult {
    private constructor(
        public readonly segmentNumber: number,
        public readonly audioDurationMs: number,
        public readonly text: string,
        public readonly segments: readonly SpeechSegment[],
        public readonly nbGeneratedTokens: number,
        public readonly nbDecodeSteps: number,
        public readonly isTruncated: boolean,
        public readonly nbLoopBreaks: number,
        public readonly loopBreakMs: number | null,
        public readonly encodeMs: number,
        public readonly decodeMs: number,
        public readonly wallMs: number,
        public readonly realTimeFactor: number,
        public readonly tokenIds: readonly number[],
    ) {}

    public static fromTranscription(
        segmentNumber: number,
        audioDurationMs: number,
        wallMs: number,
        transcription: AsrTranscription,
    ): WhisperFreeDecodeSegmentResult {
        const report = transcription.report;
        const text = transcription.segments
            .map((segment) => segment.text.trim())
            .filter((segmentText) => segmentText.length > 0)
            .join(' ');

        return new WhisperFreeDecodeSegmentResult(
            segmentNumber,
            audioDurationMs,
            text,
            transcription.segments,
            report.nbGeneratedTokens,
            report.nbDecodeSteps,
            report.isTruncated,
            report.nbLoopBreaks,
            report.loopBreakMs,
            report.encodeMs,
            report.decodeMs,
            wallMs,
            audioDurationMs > 0 ? wallMs / audioDurationMs : 0,
            transcription.tokenIds,
        );
    }
}
