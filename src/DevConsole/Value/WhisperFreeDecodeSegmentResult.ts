import type { AsrTranscription, SpeechSegment } from '@/InferenceModel/Asr';

/** Transcript, decoder counters and timings of one segment of the Whisper free-decode benchmark. */
export class WhisperFreeDecodeSegmentResult {
    public readonly segmentNumber: number;
    public readonly audioDurationMs: number;
    public readonly text: string;
    public readonly segments: readonly SpeechSegment[];
    public readonly nbGeneratedTokens: number;
    public readonly nbDecodeSteps: number;
    public readonly isTruncated: boolean;
    public readonly nbLoopBreaks: number;
    public readonly loopBreakMs: number | null;
    public readonly encodeMs: number;
    public readonly decodeMs: number;
    public readonly wallMs: number;
    public readonly realTimeFactor: number;
    public readonly tokenIds: readonly number[];

    private constructor(
        segmentNumber: number,
        audioDurationMs: number,
        text: string,
        wallMs: number,
        transcription: AsrTranscription,
    ) {
        const report = transcription.report;
        this.segmentNumber = segmentNumber;
        this.audioDurationMs = audioDurationMs;
        this.text = text;
        this.segments = transcription.segments;
        this.nbGeneratedTokens = report.generation.nbGeneratedTokens;
        this.nbDecodeSteps = report.generation.nbDecodeSteps;
        this.isTruncated = report.generation.isTruncated;
        this.nbLoopBreaks = report.generation.nbLoopBreaks;
        this.loopBreakMs = report.generation.loopBreakMs;
        this.encodeMs = report.encodeMs;
        this.decodeMs = report.decodeMs;
        this.wallMs = wallMs;
        this.realTimeFactor = audioDurationMs > 0 ? wallMs / audioDurationMs : 0;
        this.tokenIds = transcription.tokenIds;
    }

    /** Joins the spoken segment texts and copies the transcription counters and timings. */
    public static fromTranscription(
        segmentNumber: number,
        audioDurationMs: number,
        wallMs: number,
        transcription: AsrTranscription,
    ): WhisperFreeDecodeSegmentResult {
        const text = transcription.segments
            .map((segment) => segment.text.trim())
            .filter((segmentText) => segmentText.length > 0)
            .join(' ');

        return new WhisperFreeDecodeSegmentResult(segmentNumber, audioDurationMs, text, wallMs, transcription);
    }
}
