import { PromptLanguage } from '@/Pipeline';
import { AnswerPrompt } from '@/Pipeline';

const prompt = new AnswerPrompt(new PromptLanguage());

describe('AnswerPrompt', () => {
    it('asks for the answer in the encounters language', () => {
        expect(prompt.getSystemPrompt('fr')).toContain('French');
        expect(prompt.getSystemPrompt('en-GB')).toContain('English');
        expect(prompt.getSystemPrompt(null)).toContain(PromptLanguage.UNKNOWN_LANGUAGE);
    });

    it('numbers the sources and asks for one bracketed source per sentence', () => {
        const system = prompt.getSystemPrompt('fr');

        expect(system).toContain('square brackets');
        expect(system).toContain('Never diagnose');
    });

    it('hands the sources under their number, in the offered order', () => {
        expect(prompt.formatUserPrompt(['Premier résumé', 'Second résumé'])).toBe(
            [AnswerPrompt.SOURCES_HEADER, '', '[1] Premier résumé', '', '[2] Second résumé'].join('\n'),
        );
    });
});
