import { PseudonymPrompt } from '@/Service/PseudonymPrompt';

describe('PseudonymPrompt', () => {
    const prompt = new PseudonymPrompt();

    it('asks for three 2 to 4 word motifs and forbids every identity clue', () => {
        const systemPrompt = prompt.getSystemPrompt();

        expect(systemPrompt).toContain('exactly 3 names');
        expect(systemPrompt).toContain('2 to 4 words');
        expect(systemPrompt).toContain('never a first name');
        expect(systemPrompt).toContain('no digits');
    });

    it('frames the session summary under a fixed label', () => {
        expect(prompt.getUserPrompt('  The patient sleeps badly.  ')).toBe('Session summary:\nThe patient sleeps badly.');
    });

    it('bounds the summary to the prompt maximum length', () => {
        const userPrompt = prompt.getUserPrompt('a'.repeat(PseudonymPrompt.MAX_SUMMARY_CHARS + 500));

        expect(userPrompt).toBe(`Session summary:\n${'a'.repeat(PseudonymPrompt.MAX_SUMMARY_CHARS)}`);
    });
});
