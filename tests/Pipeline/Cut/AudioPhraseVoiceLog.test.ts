import { AudioCutterPolicy } from '../../../src/Pipeline/Cut/AudioCutterPolicy';
import { AudioPhraseVoiceLog } from '../../../src/Pipeline/Cut/AudioPhraseVoiceLog';

const SAMPLE_RATE_HZ = 16000;
const WINDOW_SAMPLES = 512;
const POLICY = AudioCutterPolicy.createForAsr(30000);
const SEGMENT_MS = (WINDOW_SAMPLES / SAMPLE_RATE_HZ) * 1000;
const GAP_WINDOWS = Math.ceil(POLICY.speechGapMs / SEGMENT_MS);

describe('AudioPhraseVoiceLog', () => {
    it('classifies segments at or above the silence threshold as voiced', () => {
        const voiceLog = new AudioPhraseVoiceLog(POLICY, SAMPLE_RATE_HZ, WINDOW_SAMPLES);

        voiceLog.appendProbability(POLICY.silenceThreshold);
        voiceLog.appendProbability(POLICY.silenceThreshold - 0.01);

        expect(voiceLog.isVoicedAt(0)).toBe(true);
        expect(voiceLog.isVoicedAt(1)).toBe(false);
    });

    it('marks padding segments as non-voiced', () => {
        const voiceLog = new AudioPhraseVoiceLog(POLICY, SAMPLE_RATE_HZ, WINDOW_SAMPLES);

        voiceLog.markPadding(3);

        expect(voiceLog.isVoicedAt(0)).toBe(false);
        expect(voiceLog.isVoicedAt(1)).toBe(false);
        expect(voiceLog.isVoicedAt(2)).toBe(false);
        expect(voiceLog.getNbTrailingSilentFrames()).toBe(3);
    });

    it('reports a closing gap only once the trailing silence reaches the speech gap', () => {
        const voiceLog = new AudioPhraseVoiceLog(POLICY, SAMPLE_RATE_HZ, WINDOW_SAMPLES);

        for (let index = 0; index < GAP_WINDOWS - 1; index += 1) {
            voiceLog.appendProbability(0);
        }
        expect(voiceLog.hasClosingGap()).toBe(false);

        voiceLog.appendProbability(0);
        expect(voiceLog.hasClosingGap()).toBe(true);
    });

    it('counts only the trailing silent run', () => {
        const voiceLog = new AudioPhraseVoiceLog(POLICY, SAMPLE_RATE_HZ, WINDOW_SAMPLES);

        voiceLog.appendProbability(0);
        voiceLog.appendProbability(0);
        voiceLog.appendProbability(POLICY.voicedThreshold);
        voiceLog.appendProbability(0);

        expect(voiceLog.getNbTrailingSilentFrames()).toBe(1);
    });

    it('keeps only the flags from the given segment count on', () => {
        const voiceLog = new AudioPhraseVoiceLog(POLICY, SAMPLE_RATE_HZ, WINDOW_SAMPLES);

        voiceLog.appendProbability(POLICY.voicedThreshold);
        voiceLog.appendProbability(0);
        voiceLog.appendProbability(POLICY.voicedThreshold);
        voiceLog.keepFrom(1);

        expect(voiceLog.isVoicedAt(0)).toBe(false);
        expect(voiceLog.isVoicedAt(1)).toBe(true);
    });

    it('clears every flag', () => {
        const voiceLog = new AudioPhraseVoiceLog(POLICY, SAMPLE_RATE_HZ, WINDOW_SAMPLES);

        voiceLog.appendProbability(POLICY.voicedThreshold);
        voiceLog.clear();

        expect(voiceLog.hasClosingGap()).toBe(false);
        expect(voiceLog.getNbTrailingSilentFrames()).toBe(0);
    });
});
