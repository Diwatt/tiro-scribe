import { PseudonymPrompt } from '@/Pipeline/Naming/PseudonymPrompt';
import { PromptLanguage } from '@/Pipeline/PromptLanguage';

describe(PseudonymPrompt, () => {
    const prompt = new PseudonymPrompt(new PromptLanguage());

    it('asks for short images read line by line with the useful bounds', () => {
        const systemPrompt = prompt.getSystemPrompt('en');

        expect(systemPrompt).toContain('6 short images');
        expect(systemPrompt).toContain('one image per line');
        expect(systemPrompt).toContain('2 to 4 words each');
        expect(systemPrompt).toContain('lowercase except the first letter');
        expect(systemPrompt).toContain('Never use a name, a place, a job, an age or an illness');
    });

    it('asks for plain lines without a structured example to copy', () => {
        const systemPrompt = prompt.getSystemPrompt('fr');

        expect(systemPrompt).not.toContain('{');
        expect(systemPrompt).not.toContain('json');
        expect(systemPrompt).not.toContain('[');
    });

    it('names the encounter language explicitly', () => {
        expect(prompt.getSystemPrompt('fr')).toContain('suggest 6 short images in French');
        expect(prompt.getSystemPrompt('fr-CA')).toContain('in French');
    });

    it('falls back to the text language on an unknown or absent tag', () => {
        expect(prompt.getSystemPrompt('xx')).toContain(`in ${PromptLanguage.UNKNOWN_LANGUAGE}`);
        expect(prompt.getSystemPrompt(null)).toContain(`in ${PromptLanguage.UNKNOWN_LANGUAGE}`);
    });

    it('frames the session summary under a fixed label', () => {
        expect(prompt.getUserPrompt('  The patient sleeps badly.  ')).toBe('Session summary:\nThe patient sleeps badly.');
    });

    it('bounds the summary to the prompt maximum length', () => {
        const userPrompt = prompt.getUserPrompt('a'.repeat(PseudonymPrompt.MAX_SUMMARY_CHARS + 500));

        expect(userPrompt).toBe(`Session summary:\n${'a'.repeat(PseudonymPrompt.MAX_SUMMARY_CHARS)}`);
    });
});
