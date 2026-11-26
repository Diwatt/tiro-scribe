import { AsrBenchmarkResult } from '@/DevConsole/Data/AsrBenchmarkResult';
import { EncryptionRoundTripTiming } from '@/DevConsole/Data/EncryptionRoundTripTiming';
import { SmokeCheck, SmokeCheckId, SmokeCheckStatus } from '@/DevConsole/Data/SmokeCheck';
import { SpectrogramBenchmarkResult } from '@/DevConsole/Data/SpectrogramBenchmarkResult';
import { TimingStats } from '@/DevConsole/Data/TimingStats';
import { VadPitchSmokeSnapshot } from '@/DevConsole/Data/VadPitchSmokeSnapshot';
import { WhisperFreeDecodeResult } from '@/DevConsole/Data/WhisperFreeDecodeResult';
import { WhisperFreeDecodeSegmentResult } from '@/DevConsole/Data/WhisperFreeDecodeSegmentResult';
import { WhisperTeacherForcingModeResult } from '@/DevConsole/Data/WhisperTeacherForcingModeResult';
import { WhisperTeacherForcingSegmentResult } from '@/DevConsole/Data/WhisperTeacherForcingSegmentResult';
import { AsrTranscription, AsrTranscriptionReport, SpeechSegment, TimestampsMode } from '@/InferenceModel/Asr';

const makeTranscription = (nbLoopBreaks: number): AsrTranscription =>
    new AsrTranscription(
        [new SpeechSegment(0, 500, ' bonjour ', 0.9), new SpeechSegment(500, 900, '   ', 0.5), new SpeechSegment(900, 1000, 'à tous', 0.8)],
        'fr',
        [5, 6, 7],
        new AsrTranscriptionReport(1, 4, 3, 0, false, nbLoopBreaks, nbLoopBreaks > 0 ? 800 : null, 10, 20, 30),
    );

const makeTeacherForcingSegment = (nbTokensMatched: number, nbTokensChecked: number): WhisperTeacherForcingSegmentResult =>
    new WhisperTeacherForcingSegmentResult('window_01', 1, 1, 1, nbTokensChecked, nbTokensMatched, nbTokensChecked, TimingStats.fromDurations([1]));

describe('VadPitchSmokeSnapshot.getVerdict', () => {
    const check = (id: SmokeCheckId, status: SmokeCheckStatus): SmokeCheck =>
        SmokeCheck.create(id, 'label').withStatus(status, '', null);

    it('is failed as soon as one check failed', () => {
        const snapshot = new VadPitchSmokeSnapshot([
            check(SmokeCheckId.VadVoice, SmokeCheckStatus.Passed),
            check(SmokeCheckId.VadSilence, SmokeCheckStatus.Failed),
        ]);

        expect(snapshot.getVerdict()).toBe(SmokeCheckStatus.Failed);
    });

    it('is passed only when every check passed', () => {
        const snapshot = new VadPitchSmokeSnapshot([
            check(SmokeCheckId.VadVoice, SmokeCheckStatus.Passed),
            check(SmokeCheckId.VadSilence, SmokeCheckStatus.Passed),
        ]);

        expect(snapshot.getVerdict()).toBe(SmokeCheckStatus.Passed);
    });

    it('is pending while a check is not finished', () => {
        const snapshot = new VadPitchSmokeSnapshot([
            check(SmokeCheckId.VadVoice, SmokeCheckStatus.Passed),
            check(SmokeCheckId.VadSilence, SmokeCheckStatus.Running),
        ]);

        expect(snapshot.getVerdict()).toBe(SmokeCheckStatus.Pending);
    });

    it('is pending without any check', () => {
        expect(new VadPitchSmokeSnapshot().getVerdict()).toBe(SmokeCheckStatus.Pending);
    });
});

describe('AsrBenchmarkResult.create', () => {
    it('derives the real-time factor from the transcription time', () => {
        const result = AsrBenchmarkResult.create('hello', 2000, 300, 500);

        expect(result.realTimeFactor).toBe(0.25);
        expect(result.loadMs).toBe(300);
        expect(result.transcribeMs).toBe(500);
    });

    it('reports a zero real-time factor for zero-length audio', () => {
        expect(AsrBenchmarkResult.create('', 0, 300, 500).realTimeFactor).toBe(0);
    });
});

describe('SpectrogramBenchmarkResult.create', () => {
    it('derives the real-time factor from the compute time', () => {
        const result = SpectrogramBenchmarkResult.create('Log-mel', 28_000, 280);

        expect(result.realTimeFactor).toBeCloseTo(0.01, 10);
        expect(result.audioDurationMs).toBe(28_000);
        expect(result.computeMs).toBe(280);
    });
});

describe('WhisperFreeDecodeSegmentResult.fromTranscription', () => {
    it('joins the non-blank segment texts and copies the report counters', () => {
        const segment = WhisperFreeDecodeSegmentResult.fromTranscription(3, 1000, 250, makeTranscription(1));

        expect(segment.segmentNumber).toBe(3);
        expect(segment.text).toBe('bonjour à tous');
        expect(segment.nbGeneratedTokens).toBe(3);
        expect(segment.nbDecodeSteps).toBe(4);
        expect(segment.nbLoopBreaks).toBe(1);
        expect(segment.loopBreakMs).toBe(800);
        expect(segment.encodeMs).toBe(10);
        expect(segment.decodeMs).toBe(20);
        expect(segment.tokenIds).toEqual([5, 6, 7]);
        expect(segment.realTimeFactor).toBe(0.25);
    });

    it('reports a zero real-time factor for zero-length audio', () => {
        expect(WhisperFreeDecodeSegmentResult.fromTranscription(1, 0, 250, makeTranscription(0)).realTimeFactor).toBe(0);
    });
});

describe('WhisperFreeDecodeResult.create', () => {
    const encryptionRoundTrip = new EncryptionRoundTripTiming(2000, 5, 7, 64_000);

    it('sums audio, wall time and loop breaks over the segments', () => {
        const segments = [
            WhisperFreeDecodeSegmentResult.fromTranscription(1, 1000, 200, makeTranscription(1)),
            WhisperFreeDecodeSegmentResult.fromTranscription(2, 1000, 300, makeTranscription(2)),
        ];

        const result = WhisperFreeDecodeResult.create('whisper', '1.0', 'e.pte', 's.pte', 'fr', 40, segments, encryptionRoundTrip);

        expect(result.audioDurationMs).toBe(2000);
        expect(result.wallMs).toBe(500);
        expect(result.realTimeFactor).toBe(0.25);
        expect(result.nbLoopBreaks).toBe(3);
        expect(result.segments).toHaveLength(2);
        expect(result.encryptionRoundTrip).toBe(encryptionRoundTrip);
    });

    it('reports a zero real-time factor without any segment', () => {
        const result = WhisperFreeDecodeResult.create('whisper', '1.0', 'e.pte', 's.pte', 'fr', 40, [], encryptionRoundTrip);

        expect(result.realTimeFactor).toBe(0);
    });
});

describe('WhisperTeacherForcingModeResult.create', () => {
    const stats = TimingStats.fromDurations([1]);

    it('derives the real-time factor and sums the token agreement over the segments', () => {
        const result = WhisperTeacherForcingModeResult.create(
            TimestampsMode.WithTimestamps,
            60_000,
            30_000,
            stats,
            stats,
            stats,
            [makeTeacherForcingSegment(3, 4), makeTeacherForcingSegment(2, 5)],
        );

        expect(result.realTimeFactor).toBe(0.5);
        expect(result.nbTokensMatched).toBe(5);
        expect(result.nbTokensChecked).toBe(9);
    });

    it('reports a zero real-time factor for zero-length audio', () => {
        const result = WhisperTeacherForcingModeResult.create(TimestampsMode.WithTimestamps, 0, 30_000, stats, stats, stats, []);

        expect(result.realTimeFactor).toBe(0);
    });
});
