import type { EncryptionRoundTripTiming } from './EncryptionRoundTripTiming';
import type { WhisperFreeDecodeLoad } from './WhisperFreeDecodeLoad';
import type { WhisperFreeDecodeSegmentResult } from './WhisperFreeDecodeSegmentResult';

/** Whole Whisper free-decode run: engine, loaded programs, totals and per-segment results in execution order. */
export class WhisperFreeDecodeResult {
    public readonly engineName: string;
    public readonly engineVersion: string;
    public readonly encoderFileName: string;
    public readonly stateFileName: string;
    public readonly languageTag: string;
    public readonly loadMs: number;
    public readonly audioDurationMs: number;
    public readonly wallMs: number;
    public readonly realTimeFactor: number;
    public readonly nbLoopBreaks: number;
    public readonly segments: readonly WhisperFreeDecodeSegmentResult[];
    public readonly encryptionRoundTrip: EncryptionRoundTripTiming;

    private constructor(
        load: WhisperFreeDecodeLoad,
        audioDurationMs: number,
        wallMs: number,
        nbLoopBreaks: number,
        segments: readonly WhisperFreeDecodeSegmentResult[],
        encryptionRoundTrip: EncryptionRoundTripTiming,
    ) {
        this.engineName = load.engineName;
        this.engineVersion = load.engineVersion;
        this.encoderFileName = load.encoderFileName;
        this.stateFileName = load.stateFileName;
        this.languageTag = load.languageTag;
        this.loadMs = load.loadMs;
        this.audioDurationMs = audioDurationMs;
        this.wallMs = wallMs;
        this.realTimeFactor = audioDurationMs > 0 ? wallMs / audioDurationMs : 0;
        this.nbLoopBreaks = nbLoopBreaks;
        this.segments = [...segments];
        this.encryptionRoundTrip = encryptionRoundTrip;
    }

    /** Sums the segments into run totals. */
    public static create(
        load: WhisperFreeDecodeLoad,
        segments: readonly WhisperFreeDecodeSegmentResult[],
        encryptionRoundTrip: EncryptionRoundTripTiming,
    ): WhisperFreeDecodeResult {
        const audioDurationMs = segments.reduce((total, segment) => total + segment.audioDurationMs, 0);
        const wallMs = segments.reduce((total, segment) => total + segment.wallMs, 0);
        const nbLoopBreaks = segments.reduce((total, segment) => total + segment.nbLoopBreaks, 0);

        return new WhisperFreeDecodeResult(load, audioDurationMs, wallMs, nbLoopBreaks, segments, encryptionRoundTrip);
    }
}
