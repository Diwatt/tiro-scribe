import { WindowText } from '@/DevConsole/E2e/WindowText';

describe(WindowText, () => {
    it('joins every window on its own labeled line for the full transcript', () => {
        const transcript = WindowText.fullTranscriptOf([
            new WindowText(1, 'first window words'),
            new WindowText(2, 'second window words'),
            new WindowText(3, ''),
        ]);

        expect(transcript).toBe('w1: first window words\nw2: second window words\nw3: ');
    });

    it('returns an empty transcript for an empty run', () => {
        expect(WindowText.fullTranscriptOf([])).toBe('');
    });
});
