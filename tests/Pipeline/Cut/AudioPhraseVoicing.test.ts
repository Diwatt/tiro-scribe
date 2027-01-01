import { AudioCutterPolicy } from '../../../src/Pipeline/Cut/Value/AudioCutterPolicy';
import { AudioPhraseVoicing } from '../../../src/Pipeline/Cut/AudioPhraseVoicing';

const SAMPLE_RATE_HZ = 16000;
const WINDOW_SAMPLES = 512;
const POLICY = AudioCutterPolicy.createForAsr(30000);
const SEGMENT_MS = (WINDOW_SAMPLES / SAMPLE_RATE_HZ) * 1000;
const GAP_WINDOWS = Math.ceil(POLICY.speechGapMs / SEGMENT_MS);

describe('AudioPhraseVoicing', () => {
    it('classifies segments at or above the silence threshold as voiced', () => {
        const voicing = new AudioPhraseVoicing(POLICY, SAMPLE_RATE_HZ, WINDOW_SAMPLES);

        voicing.appendProbability(POLICY.voicing.silenceThreshold);
        voicing.appendProbability(POLICY.voicing.silenceThreshold - 0.01);

        expect(voicing.isVoicedAt(0)).toBe(true);
        expect(voicing.isVoicedAt(1)).toBe(false);
    });

    it('marks padding segments as non-voiced', () => {
        const voicing = new AudioPhraseVoicing(POLICY, SAMPLE_RATE_HZ, WINDOW_SAMPLES);

        voicing.markPadding(3);

        expect(voicing.isVoicedAt(0)).toBe(false);
        expect(voicing.isVoicedAt(1)).toBe(false);
        expect(voicing.isVoicedAt(2)).toBe(false);
        expect(voicing.getNbTrailingSilentFrames()).toBe(3);
    });

    it('reports a closing gap only once the trailing silence reaches the speech gap', () => {
        const voicing = new AudioPhraseVoicing(POLICY, SAMPLE_RATE_HZ, WINDOW_SAMPLES);

        for (let index = 0; index < GAP_WINDOWS - 1; index += 1) {
            voicing.appendProbability(0);
        }
        expect(voicing.hasClosingGap()).toBe(false);

        voicing.appendProbability(0);
        expect(voicing.hasClosingGap()).toBe(true);
    });

    it('counts only the trailing silent run', () => {
        const voicing = new AudioPhraseVoicing(POLICY, SAMPLE_RATE_HZ, WINDOW_SAMPLES);

        voicing.appendProbability(0);
        voicing.appendProbability(0);
        voicing.appendProbability(POLICY.voicing.voicedThreshold);
        voicing.appendProbability(0);

        expect(voicing.getNbTrailingSilentFrames()).toBe(1);
    });

    it('keeps only the flags from the given segment count on', () => {
        const voicing = new AudioPhraseVoicing(POLICY, SAMPLE_RATE_HZ, WINDOW_SAMPLES);

        voicing.appendProbability(POLICY.voicing.voicedThreshold);
        voicing.appendProbability(0);
        voicing.appendProbability(POLICY.voicing.voicedThreshold);
        voicing.keepFrom(1);

        expect(voicing.isVoicedAt(0)).toBe(false);
        expect(voicing.isVoicedAt(1)).toBe(true);
    });

    it('clears every flag', () => {
        const voicing = new AudioPhraseVoicing(POLICY, SAMPLE_RATE_HZ, WINDOW_SAMPLES);

        voicing.appendProbability(POLICY.voicing.voicedThreshold);
        voicing.clear();

        expect(voicing.hasClosingGap()).toBe(false);
        expect(voicing.getNbTrailingSilentFrames()).toBe(0);
    });
});
