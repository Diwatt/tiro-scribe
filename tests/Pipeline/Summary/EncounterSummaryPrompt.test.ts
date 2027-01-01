import { SpeechTurn } from '@/Entity/SpeechTurn';
import { SpeakerAttribution } from '@/Entity/Value/SpeakerAttribution';
import { SummaryBlock } from '@/Entity/Value/SummaryBlock';
import { PromptLanguage } from '@/Pipeline/PromptLanguage';
import { EncounterSummaryPrompt } from '@/Pipeline/Summary/EncounterSummaryPrompt';
import { SummaryBlockPlan } from '@/Pipeline/Summary/Value/SummaryBlockPlan';
import { SpeakerTurnLine } from '@/Pipeline/Summary/Value/SpeakerTurnLine';

const THERAPIST_TURN = (text: string): SpeechTurn =>
    new SpeechTurn('turn-a', 0, 1_200, text, 0.9, new SpeakerAttribution(SpeechTurn.THERAPIST_SPEAKER_LABEL));

const PATIENT_TURN = (text: string): SpeechTurn =>
    new SpeechTurn('turn-b', 1_200, 3_400, text, 0.8, new SpeakerAttribution('patient'));

const planOf = (): SummaryBlockPlan =>
    new SummaryBlockPlan(0, [
        new SpeakerTurnLine(SpeechTurn.THERAPIST_SPEAKER_LABEL, [THERAPIST_TURN('comment ça va ?')]),
        new SpeakerTurnLine('patient', [PATIENT_TURN('je dors mal')]),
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
            'Summarize this therapy session excerpt in French in one short paragraph (2 to 3 sentences, 40 to 60 words)',
        );
        expect(system).toContain('Open with the concrete thread of the excerpt, then keep only its main factual themes.');
        expect(system).toContain('Always refer to the patient in the third person.');
        expect(system).toContain(
            'Never diagnose, never interpret psychologically, never advise, and never add a fact, a number, or a name that was not explicitly stated.',
        );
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
        const mapFallback = 'in the same language as the text in one short paragraph';

        expect(prompt.getSystemSinglePassSummaryPrompt(null)).toContain(singleFallback);
        expect(prompt.getSystemSinglePassSummaryPrompt('xx')).toContain(singleFallback);
        expect(prompt.getSystemMapSummaryPrompt('')).toContain(mapFallback);
    });

    it('writes the merged summary in the encounter language with one patient term', () => {
        const system = prompt.getSystemReducePrompt('fr');

        expect(system).toContain('Merge these sequential summaries of one therapy session into one summary in French.');
        expect(system).toContain(
            'Use one constant term for the patient throughout the summary; do not alternate synonyms, and never invent a first name or a gender that was not mentioned.',
        );
        expect(system).not.toContain('never alternating synonyms or pronouns');
        expect(prompt.getSystemReducePrompt(null)).toContain('in the same language as the text.');
    });

    it('asks the single-pass and merged summaries for two short paragraphs with no filler', () => {
        const single = prompt.getSystemSinglePassSummaryPrompt('fr');
        const reduce = prompt.getSystemReducePrompt('fr');

        for (const system of [single, reduce]) {
            expect(system).toContain('60 to 100 words in two short paragraphs separated by a blank line');
            expect(system).toContain('First paragraph: one short sentence stating the concrete thread of the session.');
            expect(system).toContain('no secondary detail and no repetition');
            expect(system).toContain(
                'Start immediately with the subject or the concrete situation; never open with a generic introduction such as "In this session…" or "Au cours de cette séance…".',
            );
            expect(system).not.toContain('Never open with filler such as');
        }
        expect(single).toContain('the main factual themes or events P explicitly described or expressed');
        expect(single).not.toContain('discussed, felt, or experienced');
        expect(reduce).toContain('with only the main factual themes or events');
    });

    it('carries the same pre-MDR rule on all three summary instructions', () => {
        const rule =
            'Never diagnose, never interpret psychologically, never advise, and never add a fact, a number, or a name that was not explicitly stated.';

        for (const system of [
            prompt.getSystemMapSummaryPrompt('fr'),
            prompt.getSystemReducePrompt('fr'),
            prompt.getSystemSinglePassSummaryPrompt('fr'),
        ]) {
            expect(system).toContain(rule);
        }
    });

    it('separates the patient from the therapist on the map and single-pass summaries', () => {
        const rule =
            'Focus strictly on what P says explicitly and never attribute to P the questions, reformulations, or hypotheses of T.';

        expect(prompt.getSystemMapSummaryPrompt('fr')).toContain(rule);
        expect(prompt.getSystemSinglePassSummaryPrompt('fr')).toContain(rule);
    });

    it('keeps a greetings-only excerpt to one short sentence on the map summary', () => {
        expect(prompt.getSystemMapSummaryPrompt('fr')).toContain(
            'If the excerpt holds only greetings or logistics, say so in one short sentence instead of filling 40 to 60 words.',
        );
    });

    it('locks the merged summary to plain text without headings, markdown or block mentions', () => {
        const system = prompt.getSystemReducePrompt('fr');

        expect(system).toContain(
            'Plain text only: no title, no headings, no bullet points, no markdown, no mention of blocks or segments.',
        );
        expect(system).toContain('No "block 1", no "first part". No commentary.');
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
        expect(EncounterSummaryPrompt.VERSION).toBe('10');
    });

    it('labels the speakers without numbering the turns', () => {
        const user = prompt.formatBlockUser(planOf());

        expect(user).toContain('Speakers: T = therapist, P = patient.');
        expect(user).toContain('T: comment ça va ?');
        expect(user).toContain('P: je dors mal');
        expect(user).not.toContain('turn-a');
        expect(user).not.toContain('[1]');
    });

    it('writes one merged line per speaker change, without repeating the prefix', () => {
        const plan = new SummaryBlockPlan(0, [
            new SpeakerTurnLine(SpeechTurn.THERAPIST_SPEAKER_LABEL, [
                THERAPIST_TURN('comment ça va ?'),
                THERAPIST_TURN('et la nuit ?'),
            ]),
            new SpeakerTurnLine('patient', [PATIENT_TURN('je dors mal'), PATIENT_TURN('surtout le dimanche')]),
        ]);

        const user = prompt.formatBlockUser(plan);

        expect(user).toBe(
            'Speakers: T = therapist, P = patient.\n\nTranscript:\n' +
                'T: comment ça va ? et la nuit ?\n' +
                'P: je dors mal surtout le dimanche',
        );
    });

    it('lists the block summaries for the merge call', () => {
        const user = prompt.formatReduceUser([
            new SummaryBlock(0, 0, 1_000, 'Premier bloc.'),
            new SummaryBlock(1, 1_000, 2_000, 'Second bloc.'),
        ]);

        expect(user).toContain('[block 1] Premier bloc.');
        expect(user).toContain('[block 2] Second bloc.');
    });

    it('skips empty blocks and renumbers the remaining ones in the merge call', () => {
        const user = prompt.formatReduceUser([
            new SummaryBlock(0, 0, 1_000, 'Premier bloc.'),
            new SummaryBlock(1, 1_000, 2_000, '   '),
            new SummaryBlock(2, 2_000, 3_000, 'Troisième bloc.'),
        ]);

        expect(user).toBe('Summaries:\n[block 1] Premier bloc.\n[block 2] Troisième bloc.');
    });
});
