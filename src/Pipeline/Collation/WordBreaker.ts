import type { SpeechWord } from 'on-device-speech';
import { Container } from '@/Core/Container';
import { ComparedWord } from './Value/ComparedWord';

/**
 * WordBreaker - splits a text into the words the alignment compares: one
 * compared word per run of letters and digits, any other character (punctuation,
 * apostrophe, dash, space) breaking the run. The surface text keeps its accents
 * and case, the comparison form is lower-cased and stripped of diacritics. A
 * track word carrying spaces breaks into several compared words, all sharing the
 * same source word and its bounds.
 */
export class WordBreaker {
    /** The combining marks NFD splits the accents into: removing them gives the
     * accent-insensitive comparison form. */
    private static readonly DIACRITICS_PATTERN = /\p{Mn}/gu;

    /** Every letter and digit of every script: the bench runs in French, a
     * speaker's name or a borrowed word still has to come through. Property
     * escapes are safe on Hermes, whose compiler validates the property names
     * and therefore owns the tables. */
    private static readonly WORD_PATTERN = /[\p{L}\p{N}]+/gu;

    /** How many words the text carries, by the same word definition as the
     * alignment: one per run of letters and digits. */
    public countWords(text: string): number {
        const matches = text.match(WordBreaker.WORD_PATTERN);

        return matches === null ? 0 : matches.length;
    }

    public getWordsOf(text: string, sourceId: string, sourceWord: SpeechWord | null): ComparedWord[] {
        const matches = text.match(WordBreaker.WORD_PATTERN);
        if (matches === null) {
            return [];
        }

        return matches.map(
            (matched) => new ComparedWord(matched, WordBreaker.getNormalizedOf(matched), sourceId, sourceWord),
        );
    }

    private static getNormalizedOf(text: string): string {
        return text.normalize('NFD').replace(WordBreaker.DIACRITICS_PATTERN, '').toLowerCase();
    }
}

Container.register(WordBreaker, () => new WordBreaker());
