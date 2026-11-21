import type { EncryptionRoundTripTiming } from './EncryptionRoundTripTiming';
import type { WhisperFreeDecodeWindowResult } from './WhisperFreeDecodeWindowResult';

/** Whole Whisper free-decode run: engine, loaded programs, totals and per-window results in execution order. */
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
        public readonly windows: readonly WhisperFreeDecodeWindowResult[],
        public readonly encryptionRoundTrip: EncryptionRoundTripTiming,
    ) {}

    /** Sums the windows into run totals. */
    public static create(
        engineName: string,
        engineVersion: string,
        encoderFileName: string,
        stateFileName: string,
        languageTag: string,
        loadMs: number,
        windows: readonly WhisperFreeDecodeWindowResult[],
        encryptionRoundTrip: EncryptionRoundTripTiming,
    ): WhisperFreeDecodeResult {
        const audioDurationMs = windows.reduce((total, window) => total + window.audioDurationMs, 0);
        const wallMs = windows.reduce((total, window) => total + window.wallMs, 0);
        const nbLoopBreaks = windows.reduce((total, window) => total + window.nbLoopBreaks, 0);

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
            [...windows],
            encryptionRoundTrip,
        );
    }
}
