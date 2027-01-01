import isAlpha, { type AlphaLocale } from 'validator/lib/isAlpha';
import { Container } from '@/Core/Container';
import { Patient } from '@/Entity';
import { PromptLanguage } from '../PromptLanguage';
import type { SummaryProperNounCollection } from './Value/SummaryProperNounCollection';

/**
 * SymbolicNameChecker - whether a proposed image is a usable symbolic
 * pseudonym: 2 to 4 plain words, no identity clue. The identity checks read
 * capital letters, which only mark proper nouns where common nouns stay
 * lowercase (German capitalizes every noun).
 */
export class SymbolicNameChecker {
    public static readonly MIN_WORDS = 2;
    public static readonly MAX_WORDS = 4;
    private static readonly ALPHA_LOCALES: Readonly<Record<string, AlphaLocale>> = {
        de: 'de-DE',
        en: 'en-US',
        es: 'es-ES',
        fr: 'fr-FR',
        it: 'it-IT',
    };
    private static readonly CAPITALIZED_COMMON_NOUN_LANGUAGES: ReadonlySet<string> = new Set(['de']);
    private static readonly DEFAULT_ALPHA_LOCALE: AlphaLocale = 'fr-FR';
    private static readonly WORD_CONNECTORS = "'-’";

    public constructor(private readonly language: PromptLanguage) {}

    public isSymbolic(
        name: string,
        properNouns: SummaryProperNounCollection,
        languageTag: string,
    ): boolean {
        const words = name.split(/\s+/);
        if (!this.hasValidShape(name, words, languageTag)) {
            return false;
        }
        if (SymbolicNameChecker.CAPITALIZED_COMMON_NOUN_LANGUAGES.has(this.language.getPrimaryTag(languageTag))) {
            return true;
        }

        return SymbolicNameChecker.hasNoUppercaseAfterFirst(words) && !properNouns.contains(words);
    }

    private static hasNoUppercaseAfterFirst(words: readonly string[]): boolean {
        return words.every((word, index) => index === 0 || !SymbolicNameChecker.isUppercaseStart(word));
    }

    private static isUppercaseStart(word: string): boolean {
        const first = word.charAt(0);

        return first !== first.toLocaleLowerCase() && first === first.toLocaleUpperCase();
    }

    private hasValidShape(name: string, words: readonly string[], languageTag: string): boolean {
        if (name.length === 0 || name.length > Patient.MEMORABLE_LABEL_MAX_LENGTH) {
            return false;
        }
        const primaryTag = this.language.getPrimaryTag(languageTag);
        const locale = SymbolicNameChecker.ALPHA_LOCALES[primaryTag] ?? SymbolicNameChecker.DEFAULT_ALPHA_LOCALE;
        const isPlainWord = (word: string): boolean =>
            isAlpha(word, locale, { ignore: SymbolicNameChecker.WORD_CONNECTORS });
        if (!words.every(isPlainWord)) {
            return false;
        }

        return words.length >= SymbolicNameChecker.MIN_WORDS && words.length <= SymbolicNameChecker.MAX_WORDS;
    }
}

Container.register(SymbolicNameChecker, () => new SymbolicNameChecker(Container.get(PromptLanguage)));
