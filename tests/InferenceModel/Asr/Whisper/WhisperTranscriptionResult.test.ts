import { TokenGenerationReport, WhisperTranscriptionResult } from '@/InferenceModel/Asr';

describe(WhisperTranscriptionResult, () => {
    it('builds the transcribe report from the run counters and the call wall time', () => {
        const run = new WhisperTranscriptionResult(
            [],
            new TokenGenerationReport(7, 2, 9, true, 1, 1000),
            [1, 2],
            12,
            34,
        );

        const report = run.buildReport(56);

        expect(report.nbEncodes).toBe(1);
        expect(report.generation.nbDecodeSteps).toBe(9);
        expect(report.generation.nbGeneratedTokens).toBe(7);
        expect(report.generation.nbSpecialTokens).toBe(2);
        expect(report.generation.isTruncated).toBe(true);
        expect(report.generation.nbLoopBreaks).toBe(1);
        expect(report.generation.loopBreakMs).toBe(1000);
        expect(report.encodeMs).toBe(12);
        expect(report.decodeMs).toBe(34);
        expect(report.wallMs).toBe(56);
    });
});
