import { AbstractInflector } from './AbstractInflector';

/**
 * SpanishInflector - Spanish noun pluralize/singularize over normalized tokens.
 * Rules ported from symfony/string SpanishInflector (MIT, Fabien Potencier),
 * adapted to accent-free lowercase tokens (SearchTextTokenizer output).
 */
export class SpanishInflector extends AbstractInflector {
    private static readonly PLURALIZE_RULES: readonly (readonly [RegExp, string])[] = [
        [/(si|no)$/i, '$1es'],
        [/([aeiou])$/i, '$1s'],
        [/as$/i, 'ases'],
        [/es$/i, 'eses'],
        [/is$/i, 'ises'],
        [/os$/i, 'oses'],
        [/us$/i, 'uses'],
        [/an$/i, 'anes'],
        [/en$/i, 'enes'],
        [/in$/i, 'ines'],
        [/on$/i, 'ones'],
        [/un$/i, 'unes'],
        [/(l|r|n|d|j|s|x|ch|y)$/i, '$1es'],
        [/(z)$/i, 'ces'],
    ];

    private static readonly SINGULARIZE_RULES: readonly (readonly [RegExp, string])[] = [
        [/(si|no)es$/i, '$1'],
        [/iones$/i, 'ion'],
        [/ces$/i, 'z'],
        [/(\w)ases$/i, '$1as'],
        [/eses$/i, 'es'],
        [/ises$/i, 'is'],
        [/(\w{2,})oses$/i, '$1os'],
        [/(\w)uses$/i, '$1us'],
        [/(l|r|n|d|j|s|x|ch|y)e?s$/i, '$1'],
        [/([aeiou])s$/i, '$1'],
    ];

    private static readonly UNINFLECTED_PATTERN =
        /^(lunes|martes|miercoles|jueves|viernes|analisis|torax|yo|pies)$/i;

    private static readonly UNINFLECTED_SUFFIX_PATTERN = /.*pies$/i;

    public pluralize(word: string): string[] {
        if (SpanishInflector.isUninflected(word)) {
            return [word];
        }

        return [SpanishInflector.applyRules(word, SpanishInflector.PLURALIZE_RULES) ?? `${word}s`];
    }

    public singularize(word: string): string[] {
        if (SpanishInflector.isUninflected(word)) {
            return [word];
        }

        return [SpanishInflector.applyRules(word, SpanishInflector.SINGULARIZE_RULES) ?? word];
    }

    private static applyRules(word: string, rules: readonly (readonly [RegExp, string])[]): string | null {
        for (const [pattern, replacement] of rules) {
            if (pattern.test(word)) {
                return word.replace(pattern, replacement);
            }
        }

        return null;
    }

    private static isUninflected(word: string): boolean {
        return (
            SpanishInflector.UNINFLECTED_PATTERN.test(word) ||
            SpanishInflector.UNINFLECTED_SUFFIX_PATTERN.test(word)
        );
    }
}
