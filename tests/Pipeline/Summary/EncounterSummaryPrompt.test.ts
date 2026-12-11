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

        expect(system).toContain('- Write every theme and fact in French.');
        expect(system).not.toContain('one French therapy session');
    });

    it('names another language from its tag', () => {
        expect(prompt.getSystemSummaryPrompt('en')).toContain('- Write every theme and fact in English.');
        expect(prompt.getSystemSummaryPrompt('de')).toContain('- Write every theme and fact in German.');
    });

    it('reads a region-qualified tag as its primary language', () => {
        expect(prompt.getSystemSummaryPrompt('fr-CA')).toContain('in French.');
        expect(prompt.getSystemSummaryPrompt('EN-gb')).toContain('in English.');
    });

    it('falls back to the transcript language when the tag is unknown', () => {
        const fallback = '- Write every theme and fact in the same language as the transcript.';

        expect(prompt.getSystemSummaryPrompt(null)).toContain(fallback);
        expect(prompt.getSystemSummaryPrompt('xx')).toContain(fallback);
        expect(prompt.getSystemSummaryPrompt('')).toContain(fallback);
    });

    it('writes the merged themes in the encounter language', () => {
        expect(prompt.getSystemReducePrompt('fr')).toContain('- Write every theme in French.');
        expect(prompt.getSystemReducePrompt(null)).toContain(
            '- Write every theme in the same language as the themes below.',
        );
    });

    it('shows the citation example without biasing the output language', () => {
        const system = prompt.getSystemSummaryPrompt('fr');

        expect(system).toContain('like "The patient sleeps badly. [12]"');
        expect(system).not.toContain('depression');
    });

    it('warns the block call against copying the example', () => {
        const system = prompt.getSystemSummaryPrompt('fr');

        expect(system).toContain(
            '- The example above shows the format only: never copy it, write what the transcript says.',
        );
        expect(prompt.getSystemReducePrompt('fr')).not.toContain('never copy it');
    });

    it('bumps the prompt version when the wording changes', () => {
        expect(EncounterSummaryPrompt.VERSION).toBe('4');
    });

    it('numbers the block turns from one and labels the speakers', () => {
        const user = prompt.formatBlockUser(planOf(), 3);

        expect(user).toContain('Session block 1 of 3.');
        expect(user).toContain('[1] T: comment ça va ?');
        expect(user).toContain('[2] P: je dors mal');
        expect(user).not.toContain('turn-a');
    });

    it('lists the block themes for the reduce call', () => {
        const user = prompt.formatReduceUser([
            new SummaryBlock(0, 0, 1_000, ['sommeil', 'famille'], []),
            new SummaryBlock(1, 1_000, 2_000, ['travail'], []),
        ]);

        expect(user).toContain('[block 1] sommeil; famille');
        expect(user).toContain('[block 2] travail');
    });
});
