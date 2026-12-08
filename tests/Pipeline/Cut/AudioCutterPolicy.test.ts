import { PipelineException } from '@/Exception';
import { AudioCutterPolicy } from '../../../src/Pipeline/Cut/Value/AudioCutterPolicy';

describe('AudioCutterPolicy', () => {
    describe('forAsr', () => {
        it('should build the v3 defaults scaled to the given ASR input segment', () => {
            const policy = AudioCutterPolicy.createForAsr(30000);

            expect(policy.maxRunMs).toBe(30000);
            expect(policy.minRunMs).toBe(AudioCutterPolicy.DEFAULT_MIN_RUN_MS);
            expect(policy.paddingMs).toBe(AudioCutterPolicy.DEFAULT_PADDING_MS);
            expect(policy.speechGapMs).toBe(AudioCutterPolicy.DEFAULT_SPEECH_GAP_MS);
            expect(policy.energySearchMs).toBe(AudioCutterPolicy.DEFAULT_ENERGY_SEARCH_MS);
            expect(policy.minCutTailMs).toBe(AudioCutterPolicy.DEFAULT_MIN_CUT_TAIL_MS);
            expect(policy.voicedThreshold).toBe(AudioCutterPolicy.DEFAULT_VOICED_THRESHOLD);
            expect(policy.silenceThreshold).toBe(AudioCutterPolicy.DEFAULT_SILENCE_THRESHOLD);
            expect(policy.voicedEnergyPenalty).toBe(AudioCutterPolicy.DEFAULT_VOICED_ENERGY_PENALTY);
        });
    });

    describe('forDiarization', () => {
        it('should build the diarization cut: short single-voice phrases', () => {
            const policy = AudioCutterPolicy.createForDiarization();

            expect(policy.maxRunMs).toBe(AudioCutterPolicy.DIARIZATION_MAX_RUN_MS);
            expect(policy.minRunMs).toBe(AudioCutterPolicy.DIARIZATION_MIN_RUN_MS);
            expect(policy.paddingMs).toBe(AudioCutterPolicy.DEFAULT_PADDING_MS);
            expect(policy.speechGapMs).toBe(AudioCutterPolicy.DEFAULT_SPEECH_GAP_MS);
            expect(policy.energySearchMs).toBe(AudioCutterPolicy.DEFAULT_ENERGY_SEARCH_MS);
            expect(policy.voicedThreshold).toBe(AudioCutterPolicy.DEFAULT_VOICED_THRESHOLD);
        });
    });

    describe('frameScore', () => {
        it('should add the penalty to a voiced frame', () => {
            const policy = AudioCutterPolicy.createForAsr(30000);

            expect(policy.getFrameScore(0.25, true)).toBe(1.25);
        });

        it('should leave a non-voiced frame at its energy', () => {
            const policy = AudioCutterPolicy.createForAsr(30000);

            expect(policy.getFrameScore(0.25, false)).toBe(0.25);
        });
    });

    describe('validation', () => {
        it('should reject a non positive minimum segment', () => {
            expect(() => AudioCutterPolicy.createForAsr(0)).toThrow(PipelineException);
        });

        it('should reject a max segment below the minimum segment', () => {
            expect(() => AudioCutterPolicy.createForAsr(4000)).toThrow(PipelineException);
        });

        it('should reject a non positive speech gap', () => {
            expect(() => new AudioCutterPolicy(30000, 5000, 200, 0, 5000, 1000, 0.5, 0.35, 1)).toThrow(PipelineException);
        });

        it('should reject a silence threshold above the voiced threshold', () => {
            expect(() => new AudioCutterPolicy(30000, 5000, 200, 500, 5000, 1000, 0.35, 0.5, 1)).toThrow(PipelineException);
        });
    });
});
