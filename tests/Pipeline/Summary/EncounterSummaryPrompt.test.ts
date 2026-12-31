import { SpeechTurn } from '@/Entity/SpeechTurn';
import { SummaryBlock } from '@/Entity/Value/SummaryBlock';
import { PromptLanguage } from '@/Pipeline/PromptLanguage';
import { EncounterSummaryPrompt } from '@/Pipeline/Summary/EncounterSummaryPrompt';
import { SummaryBlockPlan } from '@/Pipeline/Summary/Value/SummaryBlockPlan';

const planOf = (): SummaryBlockPlan =>
    new SummaryBlockPlan(0, [
        new SpeechTurn('turn-a', 0, 1_200, 'comment ça va ?', SpeechTurn.THERAPIST_SPEAKER_LABEL, 0.9),
        new SpeechTurn('turn-b', 1_200, 3_400, 'je dors mal', 'patient', 0.8),
    ]);

describe(EncounterSummaryPrompt, () => {
    const prompt = new EncounterSummaryPrompt(new PromptLanguage());

    it('writes the single-pass summary in the encounter language', () => {
        const system = prompt.getSystemSinglePassSummaryPrompt('fr');

        expect(system).toContain('Summarize this therapy session excerpt in French.');
        expect(system).not.toContain('one French therapy session');
    });

    it('writes the multi-block map summary in prose in the encounter language', () => {
        const system = prompt.getSystemMapSummaryPrompt('fr');

        expect(system).toContain(
            'Summarize this therapy session excerpt in French in one concise paragraph (4 to 6 sentences)',
        );
        expect(system).toContain('covering all key topics the patient discussed, felt, or experienced from start to end.');
        expect(system).toContain('Always refer to the patient in the third person.');
        expect(system).toContain('never extrapolate, invent numbers, diagnose, or add facts not explicitly stated.');
        expect(system).toContain('Plain text only, no bullet points, no title, no commentary.');
    });

    it('names another language from its tag', () => {
        expect(prompt.getSystemSinglePassSummaryPrompt('en')).toContain('in English.');
        expect(prompt.getSystemMapSummaryPrompt('de')).toContain('in German');
    });

    it('reads a region-qualified tag as its primary language', () => {
        expect(prompt.getSystemSinglePassSummaryPrompt('fr-CA')).toContain('in French.');
        expect(prompt.getSystemMapSummaryPrompt('EN-gb')).toContain('in English');
    });

    it('falls back to the text language when the tag is unknown', () => {
        const singleFallback = 'in the same language as the text.';
        const mapFallback = 'in the same language as the text in one concise paragraph';

        expect(prompt.getSystemSinglePassSummaryPrompt(null)).toContain(singleFallback);
        expect(prompt.getSystemSinglePassSummaryPrompt('xx')).toContain(singleFallback);
        expect(prompt.getSystemMapSummaryPrompt('')).toContain(mapFallback);
    });

    it('writes the merged summary in the encounter language with one patient term', () => {
        const system = prompt.getSystemReducePrompt('fr');

        expect(system).toContain('one concise, cohesive summary (1 to 2 short paragraphs) in French.');
        expect(system).toContain('Refer to the patient consistently with the same term throughout');
        expect(prompt.getSystemReducePrompt(null)).toContain('in the same language as the text.');
    });

    it('keeps the single-pass output free of structure and of an example to copy', () => {
        const system = prompt.getSystemSinglePassSummaryPrompt('fr');

        expect(system).toContain('Plain text only, no bullet points, no title, no commentary.');
        expect(system).not.toContain('[');
        expect(system).not.toContain('{"');
    });

    it('keeps the map output in prose without bullets or an example to copy', () => {
        const system = prompt.getSystemMapSummaryPrompt('fr');

        expect(system).toContain('Plain text only, no bullet points, no title, no commentary.');
        expect(system).toContain('Always refer to the patient in the third person.');
        expect(system).not.toContain('Extract 5 to 7');
        expect(system).not.toContain('{"');
    });

    it('sticks strictly to the transcript on both summary prompts but not on the merge', () => {
        expect(prompt.getSystemSinglePassSummaryPrompt('fr')).toContain('Stick strictly to the transcript.');
        expect(prompt.getSystemMapSummaryPrompt('fr')).toContain('Stick strictly to the transcript');
        expect(prompt.getSystemReducePrompt('fr')).not.toContain('Stick strictly to the transcript');
    });

    it('bumps the prompt version when the wording changes', () => {
        expect(EncounterSummaryPrompt.VERSION).toBe('8');
    });

    it('labels the speakers without numbering the turns', () => {
        const user = prompt.formatBlockUser(planOf());

        expect(user).toContain('Speakers: T = therapist, P = patient.');
        expect(user).toContain('T: comment ça va ?');
        expect(user).toContain('P: je dors mal');
        expect(user).not.toContain('turn-a');
        expect(user).not.toContain('[1]');
    });

    it('lists the block summaries for the merge call', () => {
        const user = prompt.formatReduceUser([
            new SummaryBlock(0, 0, 1_000, 'Premier bloc.'),
            new SummaryBlock(1, 1_000, 2_000, 'Second bloc.'),
        ]);

        expect(user).toContain('[block 1] Premier bloc.');
        expect(user).toContain('[block 2] Second bloc.');
    });
});
