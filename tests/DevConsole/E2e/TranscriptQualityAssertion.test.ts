import { TranscriptQualityAssertion } from '@/DevConsole/E2e/TranscriptQualityAssertion';
import { SegmentText } from '@/DevConsole/E2e/SegmentText';

const truthOf = (text: string): readonly SegmentText[] => [new SegmentText(1, text)];

describe(TranscriptQualityAssertion, () => {
    it('passes when the transcript matches the truth word for word', () => {
        const assertion = new TranscriptQualityAssertion(truthOf('un deux trois quatre'), truthOf('un deux,  trois quatre!'));

        const result = assertion.evaluate();

        expect(result.name).toBe('transcriptQuality');
        expect(result.isPassed).toBe(true);
        expect(result.detail).toContain('total WER 0.0%');
        expect(assertion.getTotalWer().nbReferenceWords).toBe(4);
    });

    it('fails when the WER goes over the threshold', () => {
        const assertion = new TranscriptQualityAssertion(truthOf('un deux trois quatre cinq'), truthOf('un deux'));

        const result = assertion.evaluate();

        expect(result.isPassed).toBe(false);
        expect(result.detail).toContain('total WER 60.0%');
    });

    it('passes a WER between segments under the threshold and details each segment', () => {
        const truth = [new SegmentText(1, 'un deux trois quatre cinq six'), new SegmentText(2, 'sept huit neuf dix')];
        const actual = [new SegmentText(1, 'un deux trois quatre cinq six'), new SegmentText(2, 'sept huit onze dix')];
        const assertion = new TranscriptQualityAssertion(truth, actual);

        const result = assertion.evaluate();

        expect(result.isPassed).toBe(true);
        expect(result.detail).toContain('s1 0.0%');
        expect(result.detail).toContain('s2 25.0%');
    });

    it('treats a segment missing from the run as fully missed words', () => {
        const truth = [new SegmentText(1, 'un deux trois'), new SegmentText(2, 'quatre cinq')];
        const actual = [new SegmentText(1, 'un deux trois')];
        const assertion = new TranscriptQualityAssertion(truth, actual);

        const result = assertion.evaluate();

        expect(result.isPassed).toBe(false);
        expect(result.detail).toContain('s2 missing');
        expect(assertion.getTotalWer().nbReferenceWords).toBe(5);
        expect(assertion.getTotalWer().nbErrors).toBe(2);
    });
});
