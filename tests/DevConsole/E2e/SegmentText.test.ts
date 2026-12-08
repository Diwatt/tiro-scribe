import { SegmentText } from '@/DevConsole/E2e/SegmentText';

describe(SegmentText, () => {
    it('joins every segment on its own labeled line for the full transcript', () => {
        const transcript = SegmentText.getFullTranscriptOf([
            new SegmentText(1, 'first segment words'),
            new SegmentText(2, 'second segment words'),
            new SegmentText(3, ''),
        ]);

        expect(transcript).toBe('s1: first segment words\ns2: second segment words\ns3: ');
    });

    it('returns an empty transcript for an empty run', () => {
        expect(SegmentText.getFullTranscriptOf([])).toBe('');
    });
});
