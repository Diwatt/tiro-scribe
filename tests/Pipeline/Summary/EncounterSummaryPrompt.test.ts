import { SpeechTurn } from '@/Entity/SpeechTurn';
import { SummaryBlock } from '@/Entity/SummaryBlock';
import { EncounterSummaryPrompt } from '@/Pipeline/Summary/EncounterSummaryPrompt';
import { SummaryBlockPlan } from '@/Pipeline/Summary/Value/SummaryBlockPlan';

const planOf = (): SummaryBlockPlan =>
    new SummaryBlockPlan(0, [
        new SpeechTurn('turn-a', 0, 1_200, 'comment ça va ?', SpeechTurn.THERAPIST_SPEAKER_LABEL, 0.9),
        new SpeechTurn('turn-b', 1_200, 3_400, 'je dors mal', 'patient', 0.8),
    ]);

describe(EncounterSummaryPrompt, () => {
    const prompt = new EncounterSummaryPrompt();

    it('writes the summary in the encounter language', () => {
        const system = prompt.getSystemSummaryPrompt('fr');

        expect(system).toContain('Summarize this therapy session excerpt in French.');
        expect(system).not.toContain('one French therapy session');
    });

    it('names another language from its tag', () => {
        expect(prompt.getSystemSummaryPrompt('en')).toContain('in English.');
        expect(prompt.getSystemSummaryPrompt('de')).toContain('in German.');
    });

    it('reads a region-qualified tag as its primary language', () => {
        expect(prompt.getSystemSummaryPrompt('fr-CA')).toContain('in French.');
        expect(prompt.getSystemSummaryPrompt('EN-gb')).toContain('in English.');
    });

    it('falls back to the transcript language when the tag is unknown', () => {
        const fallback = 'Summarize this therapy session excerpt in the same language as the transcript.';

        expect(prompt.getSystemSummaryPrompt(null)).toContain(fallback);
        expect(prompt.getSystemSummaryPrompt('xx')).toContain(fallback);
        expect(prompt.getSystemSummaryPrompt('')).toContain(fallback);
    });

    it('writes the merged summary in the encounter language', () => {
        expect(prompt.getSystemReducePrompt('fr')).toContain('one concise, cohesive summary (1 to 2 short paragraphs) in French.');
        expect(prompt.getSystemReducePrompt(null)).toContain(
            'in the same language as the summaries below.',
        );
    });

    it('keeps the output free of structure and of an example to copy', () => {
        const system = prompt.getSystemSummaryPrompt('fr');

        expect(system).toContain('Plain text only, no bullet points, no title, no commentary.');
        expect(system).not.toContain('[');
        expect(system).not.toContain('{"');
    });

    it('sticks strictly to the transcript', () => {
        expect(prompt.getSystemSummaryPrompt('fr')).toContain('Stick strictly to the transcript.');
        expect(prompt.getSystemReducePrompt('fr')).not.toContain('Stick strictly to the transcript.');
    });

    it('bumps the prompt version when the wording changes', () => {
        expect(EncounterSummaryPrompt.VERSION).toBe('6');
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
