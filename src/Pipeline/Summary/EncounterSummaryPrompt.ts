import { Container } from '@/Core/Container';
import { SpeechTurn } from '@/Entity/SpeechTurn';
import type { SummaryBlock } from '@/Entity/Value/SummaryBlock';
import type { SummaryBlockPlan } from './Value/SummaryBlockPlan';

/**
 * EncounterSummaryPrompt - the versioned wording of the summary calls: free
 * text, no structure the model must respect (no JSON, no citation). The output
 * language is the encounter's, never the app's. Bumping VERSION invalidates
 * summaries.
 */
export class EncounterSummaryPrompt {
    public static readonly VERSION = '8';
    /** Prompt vocabulary, not UI copy: the names stay English whatever the app
     * locale. An unknown tag falls back to the transcript's own language. */
    public static readonly LANGUAGE_NAMES: Readonly<Record<string, string>> = {
        de: 'German',
        en: 'English',
        es: 'Spanish',
        fr: 'French',
        it: 'Italian',
    };
    public static readonly MAP_INSTRUCTION =
        'Summarize this therapy session excerpt in {language} in one concise paragraph (4 to 6 sentences), ' +
        'covering all key topics the patient discussed, felt, or experienced from start to end. Always refer to the ' +
        'patient in the third person. Stick strictly to the transcript: never extrapolate, invent numbers, diagnose, ' +
        'or add facts not explicitly stated. Ignore greetings and small talk. Plain text only, no bullet points, no ' +
        'title, no commentary.';
    public static readonly REDUCE_INSTRUCTION =
        'Merge these sequential summaries of one therapy session into one concise, cohesive summary ' +
        '(1 to 2 short paragraphs) in {language}. Do not add facts, advice, or diagnosis. Refer to the patient ' +
        'consistently with the same term throughout, never alternating synonyms or pronouns. Plain text only.';
    public static readonly SINGLE_PASS_INSTRUCTION =
        'Summarize this therapy session excerpt in {language}. Focus on what the patient discussed, felt, or ' +
        'experienced. Stick strictly to the transcript. Ignore greetings and small talk. Plain text only, no ' +
        'bullet points, no title, no commentary.';
    public static readonly SPEAKER_HEADER = 'Speakers: T = therapist, P = patient.';

    public formatBlockUser(plan: SummaryBlockPlan): string {
        const lines = [EncounterSummaryPrompt.SPEAKER_HEADER, '', 'Transcript:'];
        for (const turn of plan.turns) {
            lines.push(`${EncounterSummaryPrompt.getSpeakerOf(turn)}: ${turn.text}`);
        }

        return lines.join('\n');
    }

    public formatReduceUser(blocks: readonly SummaryBlock[]): string {
        const lines = ['Summaries:'];
        for (const block of blocks) {
            lines.push(`[block ${block.index + 1}] ${block.text.trim()}`);
        }

        return lines.join('\n');
    }

    public getSystemMapSummaryPrompt(languageTag: string | null): string {
        return EncounterSummaryPrompt.MAP_INSTRUCTION.replace(
            '{language}',
            EncounterSummaryPrompt.getLanguageNameOf(languageTag) ?? 'the same language as the transcript',
        );
    }

    public getSystemReducePrompt(languageTag: string | null): string {
        return EncounterSummaryPrompt.REDUCE_INSTRUCTION.replace(
            '{language}',
            EncounterSummaryPrompt.getLanguageNameOf(languageTag) ?? 'the same language as the summaries below',
        );
    }

    public getSystemSinglePassSummaryPrompt(languageTag: string | null): string {
        return EncounterSummaryPrompt.SINGLE_PASS_INSTRUCTION.replace(
            '{language}',
            EncounterSummaryPrompt.getLanguageNameOf(languageTag) ?? 'the same language as the transcript',
        );
    }

    /** The primary subtag only: `fr-CA` and `fr` name the same language. */
    private static getLanguageNameOf(languageTag: string | null): string | null {
        if (languageTag === null) {
            return null;
        }
        const primaryTag = languageTag.trim().toLowerCase().split('-')[0] ?? '';

        return EncounterSummaryPrompt.LANGUAGE_NAMES[primaryTag] ?? null;
    }

    private static getSpeakerOf(turn: SpeechTurn): string {
        return turn.speakerLabel === SpeechTurn.THERAPIST_SPEAKER_LABEL ? 'T' : 'P';
    }
}

Container.register(EncounterSummaryPrompt, () => new EncounterSummaryPrompt());
