import { VoiceprintVector } from '@/Pipeline/Diarize/Value/VoiceprintVector';

describe(VoiceprintVector, () => {
    it('normalises the values it is built from', () => {
        const vector = VoiceprintVector.fromValues([3, 4]);

        expect(vector.values).toEqual([0.6, 0.8]);
    });

    it('keeps a zero vector instead of dividing by zero', () => {
        expect(VoiceprintVector.fromValues([0, 0]).values).toEqual([0, 0]);
    });

    it('measures the cosine against another voiceprint', () => {
        const first = VoiceprintVector.fromValues([1, 0]);
        const second = VoiceprintVector.fromValues([1, 0]);
        const opposite = VoiceprintVector.fromValues([0, 1]);

        expect(first.getCosine(second)).toBeCloseTo(1);
        expect(first.getCosine(opposite)).toBeCloseTo(0);
    });

    it('averages several voiceprints into one unit vector', () => {
        const mean = VoiceprintVector.mean([
            VoiceprintVector.fromValues([1, 0]),
            VoiceprintVector.fromValues([1, 0]),
        ]);

        expect(mean?.values).toEqual([1, 0]);
    });

    it('normalises the mean it averages from several voiceprints', () => {
        const mean = VoiceprintVector.mean([
            VoiceprintVector.fromValues([1, 0, 0, 0]),
            VoiceprintVector.fromValues([0.6, 0.8, 0, 0]),
        ]);
        const norm = Math.sqrt((mean?.values ?? []).reduce((sum, value) => sum + value * value, 0));

        expect(norm).toBeCloseTo(1, 12);
        expect(mean?.values[0]).toBeCloseTo(0.8 / Math.sqrt(0.8), 12);
        expect(mean?.values[1]).toBeCloseTo(0.4 / Math.sqrt(0.8), 12);
        expect(mean?.values[2]).toBe(0);
        expect(mean?.values[3]).toBe(0);
    });

    it('returns null when there is nothing to average', () => {
        expect(VoiceprintVector.mean([])).toBeNull();
    });
});
