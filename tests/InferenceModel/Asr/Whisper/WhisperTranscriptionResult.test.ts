import { WhisperTranscriptionResult } from '@/InferenceModel/Asr';

describe(WhisperTranscriptionResult, () => {
    it('builds the transcribe report from the run counters and the call wall time', () => {
        const run = new WhisperTranscriptionResult([], 7, 2, 9, true, 1, 1000, [1, 2], 12, 34);

        const report = run.buildReport(56);

        expect(report.nbEncodes).toBe(1);
        expect(report.nbDecodeSteps).toBe(9);
        expect(report.nbGeneratedTokens).toBe(7);
        expect(report.nbSpecialTokens).toBe(2);
        expect(report.isTruncated).toBe(true);
        expect(report.nbLoopBreaks).toBe(1);
        expect(report.loopBreakMs).toBe(1000);
        expect(report.encodeMs).toBe(12);
        expect(report.decodeMs).toBe(34);
        expect(report.wallMs).toBe(56);
    });
});
