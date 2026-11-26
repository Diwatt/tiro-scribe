import type { EncryptionRoundTripTiming } from './EncryptionRoundTripTiming';
import type { WhisperFreeDecodeSegmentResult } from './WhisperFreeDecodeSegmentResult';

/** Whole Whisper free-decode run: engine, loaded programs, totals and per-segment results in execution order. */
export class WhisperFreeDecodeResult {
    private constructor(
        public readonly engineName: string,
        public readonly engineVersion: string,
        public readonly encoderFileName: string,
        public readonly stateFileName: string,
        public readonly languageTag: string,
        public readonly loadMs: number,
        public readonly audioDurationMs: number,
        public readonly wallMs: number,
        public readonly realTimeFactor: number,
        public readonly nbLoopBreaks: number,
        public readonly segments: readonly WhisperFreeDecodeSegmentResult[],
        public readonly encryptionRoundTrip: EncryptionRoundTripTiming,
    ) {}

    /** Sums the segments into run totals. */
    public static create(
        engineName: string,
        engineVersion: string,
        encoderFileName: string,
        stateFileName: string,
        languageTag: string,
        loadMs: number,
        segments: readonly WhisperFreeDecodeSegmentResult[],
        encryptionRoundTrip: EncryptionRoundTripTiming,
    ): WhisperFreeDecodeResult {
        const audioDurationMs = segments.reduce((total, segment) => total + segment.audioDurationMs, 0);
        const wallMs = segments.reduce((total, segment) => total + segment.wallMs, 0);
        const nbLoopBreaks = segments.reduce((total, segment) => total + segment.nbLoopBreaks, 0);

        return new WhisperFreeDecodeResult(
            engineName,
            engineVersion,
            encoderFileName,
            stateFileName,
            languageTag,
            loadMs,
            audioDurationMs,
            wallMs,
            audioDurationMs > 0 ? wallMs / audioDurationMs : 0,
            nbLoopBreaks,
            [...segments],
            encryptionRoundTrip,
        );
    }
}
