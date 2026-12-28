import { AbstractInflector } from './AbstractInflector';

/**
 * FrenchInflector - French noun pluralize/singularize over normalized tokens.
 * Rules ported from symfony/string FrenchInflector (MIT, Fabien Potencier),
 * adapted to accent-free lowercase tokens (SearchTextTokenizer output).
 */
export class FrenchInflector extends AbstractInflector {
    private static readonly PLURALIZE_RULES: readonly (readonly [RegExp, string])[] = [
        [/(s|x|z)$/i, '$1'],
        [/(eau)$/i, '$1x'],
        [/^(landau)$/i, '$1s'],
        [/(au)$/i, '$1x'],
        [/^(pneu|bleu|emeu)$/i, '$1s'],
        [/(eu)$/i, '$1x'],
        [/^(bal|carnaval|caracal|chacal|choral|corral|etal|festival|recital|regal|val)$/i, '$1s'],
        [/al$/i, 'aux'],
        [/^(aspir|b|cor|em|ferm|soupir|trav|vant|vitr)ail$/i, '$1aux'],
        [/^(bij|caill|ch|gen|hib|jouj|p)ou$/i, '$1oux'],
        [/^(cinquante|soixante|mille)$/i, '$1'],
        [/^(mon|ma)(sieur|dame|demoiselle|seigneur)$/, 'mes$2s'],
        [/^(Mon|Ma)(sieur|dame|demoiselle|seigneur)$/, 'Mes$2s'],
    ];

    private static readonly SINGULARIZE_RULES: readonly (readonly [RegExp, string])[] = [
        [/((aspir|b|cor|em|ferm|soupir|trav|vant|vitr))aux$/i, '$1ail'],
        [/(eau)x$/i, '$1'],
        [
            /(amir|anim|arsen|boc|can|capit|capor|chev|crist|gener|hopit|ide|journ|littor|loc|m|met|miner|princip|radic|termin)aux$/i,
            '$1al',
        ],
        [/(au)x$/i, '$1'],
        [/(eu)x$/i, '$1'],
        [/(bij|caill|ch|gen|hib|jouj|p)oux$/i, '$1ou'],
        [/^mes(dame|demoiselle)s$/, 'ma$1'],
        [/^Mes(dame|demoiselle)s$/, 'Ma$1'],
        [/^mes(sieur|seigneur)s$/, 'mon$1'],
        [/^Mes(sieur|seigneur)s$/, 'Mon$1'],
        [/s$/i, ''],
    ];

    private static readonly UNINFLECTED_PATTERN =
        /^(abces|acces|abus|albatros|anchois|anglais|autobus|bois|brebis|carquois|cas|chas|colis|concours|corps|cours|cypres|deces|devis|discours|dos|embarras|engrais|entrelacs|exces|fils|fois|gachis|gars|glas|heros|intrus|jars|jus|kermes|lacis|legs|lilas|marais|mars|matelas|mepris|mets|mois|mors|obus|os|palais|paradis|parcours|pardessus|pays|plusieurs|poids|pois|pouls|printemps|processus|progres|puits|pus|rabais|radis|recors|recours|refus|relais|remords|remous|rictus|rhinoceros|repas|rubis|sans|sas|secours|sens|souris|succes|talus|tapis|tas|taudis|temps|tiers|univers|velours|verglas|vernis|virus)$/i;

    public pluralize(word: string): string[] {
        if (FrenchInflector.isUninflected(word)) {
            return [word];
        }

        return [FrenchInflector.applyRules(word, FrenchInflector.PLURALIZE_RULES) ?? `${word}s`];
    }

    public singularize(word: string): string[] {
        if (FrenchInflector.isUninflected(word)) {
            return [word];
        }

        return [FrenchInflector.applyRules(word, FrenchInflector.SINGULARIZE_RULES) ?? word];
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
        return FrenchInflector.UNINFLECTED_PATTERN.test(word);
    }
}
