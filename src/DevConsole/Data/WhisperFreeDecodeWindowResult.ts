import type { AsrTranscription, SpeechSegment } from '@/InferenceModel/Asr';

/** Transcript, decoder counters and timings of one window of the Whisper free-decode benchmark. */
export class WhisperFreeDecodeWindowResult {
    private constructor(
        public readonly windowNumber: number,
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
        windowNumber: number,
        audioDurationMs: number,
        wallMs: number,
        transcription: AsrTranscription,
    ): WhisperFreeDecodeWindowResult {
        const report = transcription.report;
        const text = transcription.segments
            .map((segment) => segment.text.trim())
            .filter((segmentText) => segmentText.length > 0)
            .join(' ');

        return new WhisperFreeDecodeWindowResult(
            windowNumber,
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
