import { Container } from '@/Core/Container';
import { SpeechTurn } from '@/Entity/SpeechTurn';
import type { SummaryBlock } from '@/Entity/Value/SummaryBlock';
import { PromptLanguage } from '../PromptLanguage';
import type { SummaryBlockPlan } from './Value/SummaryBlockPlan';

/**
 * EncounterSummaryPrompt - the versioned wording of the summary calls: free
 * text, no structure the model must respect (no JSON, no citation). The output
 * language is the encounter's, never the app's. VERSION is stamped on every
 * persisted block; re-running old summaries is the step's contract version.
 */
export class EncounterSummaryPrompt {
    public static readonly VERSION = '10';
    public static readonly MAP_INSTRUCTION =
        'Summarize this therapy session excerpt in {language} in one short paragraph (2 to 3 sentences, 40 to 60 words). ' +
        'Open with the concrete thread of the excerpt, then keep only its main factual themes. Focus strictly on what P says ' +
        'explicitly and never attribute to P the questions, reformulations, or hypotheses of T. Always refer to the patient ' +
        'in the third person. Stick strictly to the transcript. Never diagnose, never interpret psychologically, never ' +
        'advise, and never add a fact, a number, or a name that was not explicitly stated. Ignore greetings and small talk. ' +
        'Start immediately with the subject or the concrete situation; never open with a generic introduction such as ' +
        '"In this session…" or "Au cours de cette séance…". If the excerpt holds only greetings or logistics, say so in ' +
        'one short sentence instead of filling 40 to 60 words. Plain text only, no bullet points, no title, no commentary.';
    public static readonly REDUCE_INSTRUCTION =
        'Merge these sequential summaries of one therapy session into one summary in {language}. Keep 60 to 100 words ' +
        'in two short paragraphs separated by a blank line. First paragraph: one short sentence stating the concrete ' +
        'thread of the session. Second paragraph: 2 to 3 short sentences with only the main factual themes or events, ' +
        'no secondary detail and no repetition. Start immediately with the subject or the concrete situation; never ' +
        'open with a generic introduction such as "In this session…" or "Au cours de cette séance…". Never diagnose, ' +
        'never interpret psychologically, never advise, and never add a fact, a number, or a name that was not ' +
        'explicitly stated. Use one constant term for the patient throughout the summary; do not alternate synonyms, ' +
        'and never invent a first name or a gender that was not mentioned. Plain text only: no title, no headings, no ' +
        'bullet points, no markdown, no mention of blocks or segments. No "block 1", no "first part". No commentary.';
    public static readonly SINGLE_PASS_INSTRUCTION =
        'Summarize this therapy session excerpt in {language}. Write 60 to 100 words in two short paragraphs separated ' +
        'by a blank line. First paragraph: one short sentence stating the concrete thread of the session. Second ' +
        'paragraph: 2 to 3 short sentences with only the main factual themes or events P explicitly described or ' +
        'expressed, no secondary detail and no repetition. Focus strictly on what P says explicitly and never attribute ' +
        'to P the questions, reformulations, or hypotheses of T. Start immediately with the subject or the concrete ' +
        'situation; never open with a generic introduction such as "In this session…" or "Au cours de cette séance…". ' +
        'Always refer to the patient in the third person. Stick strictly to the transcript. Never diagnose, never ' +
        'interpret psychologically, never advise, and never add a fact, a number, or a name that was not explicitly ' +
        'stated. Ignore greetings and small talk. Plain text only, no bullet points, no title, no commentary.';
    public static readonly SPEAKER_HEADER = 'Speakers: T = therapist, P = patient.';

    public constructor(private readonly language: PromptLanguage) {}

    public formatBlockUser(plan: SummaryBlockPlan): string {
        const lines = [EncounterSummaryPrompt.SPEAKER_HEADER, '', 'Transcript:'];
        for (const line of plan.lines) {
            lines.push(`${EncounterSummaryPrompt.getSpeaker(line.speakerLabel)}: ${line.getText()}`);
        }

        return lines.join('\n');
    }

    public formatReduceUser(blocks: readonly SummaryBlock[]): string {
        const lines = ['Summaries:'];
        for (const block of blocks) {
            const text = block.text.trim();
            if (text !== '') {
                lines.push(`[block ${lines.length}] ${text}`);
            }
        }

        return lines.join('\n');
    }

    public getSystemMapSummaryPrompt(languageTag: string | null): string {
        return EncounterSummaryPrompt.MAP_INSTRUCTION.replace('{language}', this.language.getLanguageName(languageTag));
    }

    public getSystemReducePrompt(languageTag: string | null): string {
        return EncounterSummaryPrompt.REDUCE_INSTRUCTION.replace('{language}', this.language.getLanguageName(languageTag));
    }

    public getSystemSinglePassSummaryPrompt(languageTag: string | null): string {
        return EncounterSummaryPrompt.SINGLE_PASS_INSTRUCTION.replace('{language}', this.language.getLanguageName(languageTag));
    }

    private static getSpeaker(speakerLabel: string): string {
        return speakerLabel === SpeechTurn.THERAPIST_SPEAKER_LABEL ? 'T' : 'P';
    }
}

Container.register(EncounterSummaryPrompt, () => new EncounterSummaryPrompt(Container.get(PromptLanguage)));
