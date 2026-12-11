import { VoiceVector } from '@/Pipeline/Diarize/Value/VoiceVector';

describe(VoiceVector, () => {
    it('normalises the values it is built from', () => {
        const vector = VoiceVector.fromValues([3, 4]);

        expect(vector.values).toEqual([0.6, 0.8]);
    });

    it('keeps a zero vector instead of dividing by zero', () => {
        expect(VoiceVector.fromValues([0, 0]).values).toEqual([0, 0]);
    });

    it('measures the cosine against another voiceprint', () => {
        const first = VoiceVector.fromValues([1, 0]);
        const second = VoiceVector.fromValues([1, 0]);
        const opposite = VoiceVector.fromValues([0, 1]);

        expect(first.getCosineOf(second)).toBeCloseTo(1);
        expect(first.getCosineOf(opposite)).toBeCloseTo(0);
    });

    it('averages several voiceprints into one unit vector', () => {
        const mean = VoiceVector.mean([VoiceVector.fromValues([1, 0]), VoiceVector.fromValues([1, 0])]);

        expect(mean?.values).toEqual([1, 0]);
    });

    it('returns null when there is nothing to average', () => {
        expect(VoiceVector.mean([])).toBeNull();
    });
});
