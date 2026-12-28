import { AbstractInflector } from './AbstractInflector';
import { SuffixRule } from './Value/SuffixRule';

/**
 * EnglishInflector - English noun pluralize/singularize over normalized tokens.
 * Tables ported from symfony/string EnglishInflector (MIT, Fabien Potencier).
 */
export class EnglishInflector extends AbstractInflector {
    private static readonly PLURALIZE_RULES: readonly SuffixRule[] = [
        new SuffixRule('ybressap', true, true, 'passersby'),
        new SuffixRule('engisni', true, true, ['insignia', 'insignias']),
        new SuffixRule('edon', true, true, 'nodes'),
        new SuffixRule('sixa', false, false, 'axes'),
        new SuffixRule('airetirc', false, false, 'criterion'),
        new SuffixRule('aluben', false, false, 'nebulae'),
        new SuffixRule('dlihc', true, true, 'children'),
        new SuffixRule('eci', false, true, 'ices'),
        new SuffixRule('ecivres', true, true, 'services'),
        new SuffixRule('efi', false, true, 'ives'),
        new SuffixRule('eifles', true, true, 'selfies'),
        new SuffixRule('eivom', true, true, 'movies'),
        new SuffixRule('esuol', false, true, 'lice'),
        new SuffixRule('esuom', false, true, 'mice'),
        new SuffixRule('esoo', false, true, 'eese'),
        new SuffixRule('es', true, true, 'ses'),
        new SuffixRule('esoog', true, true, 'geese'),
        new SuffixRule('ev', true, true, 'ves'),
        new SuffixRule('evird', false, true, 'drives'),
        new SuffixRule('evit', true, true, 'tives'),
        new SuffixRule('evom', true, true, 'moves'),
        new SuffixRule('ffats', true, true, 'staves'),
        new SuffixRule('ff', true, true, 'ffs'),
        new SuffixRule('f', true, true, ['fs', 'ves']),
        new SuffixRule('hc', true, true, 'ches'),
        new SuffixRule('hs', true, true, 'shes'),
        new SuffixRule('htoot', true, true, 'teeth'),
        new SuffixRule('mubla', true, true, 'albums'),
        new SuffixRule('murouq', true, true, ['quora', 'quorums']),
        new SuffixRule('mu', true, true, 'a'),
        new SuffixRule('namreg', false, false, 'germans'),
        new SuffixRule('namuh', true, true, 'humans'),
        new SuffixRule('namotto', true, true, 'ottomans'),
        new SuffixRule('namor', true, true, 'romans'),
        new SuffixRule('namahs', true, true, 'shamans'),
        new SuffixRule('namsilat', true, true, 'talismans'),
        new SuffixRule('nam', true, true, 'men'),
        new SuffixRule('nosrep', true, true, ['persons', 'people']),
        new SuffixRule('noiretirc', true, true, 'criteria'),
        new SuffixRule('nonemonehp', true, true, 'phenomena'),
        new SuffixRule('ohce', true, true, 'echoes'),
        new SuffixRule('oreh', true, true, 'heroes'),
        new SuffixRule('otatop', true, true, 'potatoes'),
        new SuffixRule('otamot', true, true, 'tomatoes'),
        new SuffixRule('otev', true, true, 'vetoes'),
        new SuffixRule('odeprot', true, true, 'torpedoes'),
        new SuffixRule('ograbme', true, true, 'embargoes'),
        new SuffixRule('salta', true, true, 'atlases'),
        new SuffixRule('saila', true, true, 'aliases'),
        new SuffixRule('siri', true, true, 'irises'),
        new SuffixRule('sis', true, true, 'ses'),
        new SuffixRule('ss', true, false, 'sses'),
        new SuffixRule('suballys', true, true, 'syllabi'),
        new SuffixRule('sub', true, true, 'buses'),
        new SuffixRule('suc', true, true, 'cuses'),
        new SuffixRule('supmacoppih', false, false, 'hippocampi'),
        new SuffixRule('sup', true, true, 'puses'),
        new SuffixRule('sutats', true, true, ['status', 'statuses']),
        new SuffixRule('sutcep', true, true, 'pectuses'),
        new SuffixRule('suxen', false, false, 'nexuses'),
        new SuffixRule('su', true, true, 'i'),
        new SuffixRule('swen', true, true, 'news'),
        new SuffixRule('s', true, true, 'ses'),
        new SuffixRule('toof', true, true, 'feet'),
        new SuffixRule('uae', false, true, ['eaus', 'eaux']),
        new SuffixRule('xo', false, false, 'oxen'),
        new SuffixRule('xaoh', true, false, 'hoaxes'),
        new SuffixRule('xedni', false, true, ['indices', 'indexes']),
        new SuffixRule('xaf', true, true, ['faxes', 'faxxes']),
        new SuffixRule('xo', false, true, 'oxes'),
        new SuffixRule('x', true, false, ['ces', 'xes']),
        new SuffixRule('x', false, true, 'xes'),
        new SuffixRule('yuq', true, true, 'quies'),
        new SuffixRule('y', false, true, 'ies'),
        new SuffixRule('ziuq', true, false, 'quizzes'),
        new SuffixRule('z', true, true, 'zes'),
    ];

    private static readonly SINGULARIZE_RULES: readonly SuffixRule[] = [
        new SuffixRule('saingisni', true, true, 'insigne'),
        new SuffixRule('aingisni', true, true, 'insigne'),
        new SuffixRule('ybsressap', true, true, 'passerby'),
        new SuffixRule('sedon', true, true, 'node'),
        new SuffixRule('airetcab', true, true, 'bacterium'),
        new SuffixRule('seussi', true, true, 'issue'),
        new SuffixRule('aroproc', true, true, 'corpus'),
        new SuffixRule('airetirc', true, true, 'criterion'),
        new SuffixRule('alucirruc', true, true, 'curriculum'),
        new SuffixRule('arouq', true, true, 'quorum'),
        new SuffixRule('areneg', true, true, 'genus'),
        new SuffixRule('aidem', true, true, 'medium'),
        new SuffixRule('adnaromem', true, true, 'memorandum'),
        new SuffixRule('anemonehp', true, true, 'phenomenon'),
        new SuffixRule('atarts', true, true, 'stratum'),
        new SuffixRule('ea', true, true, 'a'),
        new SuffixRule('secivres', true, true, 'service'),
        new SuffixRule('ecid', false, false, 'die'),
        new SuffixRule('eci', false, true, 'ouse'),
        new SuffixRule('esee', false, true, 'oose'),
        new SuffixRule('i', true, true, 'us'),
        new SuffixRule('nem', true, true, 'man'),
        new SuffixRule('nerdlihc', true, true, 'child'),
        new SuffixRule('nexo', false, false, 'ox'),
        new SuffixRule('seci', false, true, ['ex', 'ix', 'ice']),
        new SuffixRule('sedoc', false, true, 'code'),
        new SuffixRule('seikoo', true, true, 'ookie'),
        new SuffixRule('seifles', true, true, 'selfie'),
        new SuffixRule('seibmoz', true, true, 'zombie'),
        new SuffixRule('seivom', true, true, 'movie'),
        new SuffixRule('seman', true, false, 'name'),
        new SuffixRule('sesutcep', true, true, 'pectus'),
        new SuffixRule('teef', true, true, 'foot'),
        new SuffixRule('eseeg', true, true, 'goose'),
        new SuffixRule('hteet', true, true, 'tooth'),
        new SuffixRule('swen', true, true, 'news'),
        new SuffixRule('seiresrun', true, true, 'nursery'),
        new SuffixRule('seiresim', false, false, 'misery'),
        new SuffixRule('seiressarb', true, true, 'brasserie'),
        new SuffixRule('seiressitap', true, true, 'patisserie'),
        new SuffixRule('seiressitor', true, true, 'rotisserie'),
        new SuffixRule('seires', true, true, 'series'),
        new SuffixRule('seid', false, false, 'die'),
        new SuffixRule('seil', false, false, 'lie'),
        new SuffixRule('seip', false, false, 'pie'),
        new SuffixRule('seit', false, false, 'tie'),
        new SuffixRule('seiuq', true, true, 'quy'),
        new SuffixRule('sei', false, true, ['y', 'ie']),
        new SuffixRule('sess', true, false, 'ss'),
        new SuffixRule('sesutats', true, true, 'status'),
        new SuffixRule('sel', true, true, 'le'),
        new SuffixRule('ses', true, true, ['s', 'se', 'sis']),
        new SuffixRule('sevit', true, true, 'tive'),
        new SuffixRule('sevird', false, true, 'drive'),
        new SuffixRule('sevink', true, true, 'knife'),
        new SuffixRule('seviw', true, true, 'wife'),
        new SuffixRule('sevil', false, true, 'life'),
        new SuffixRule('sevi', true, true, 'ive'),
        new SuffixRule('sevom', true, true, 'move'),
        new SuffixRule('sev', true, true, ['f', 've', 'ff']),
        new SuffixRule('sexa', false, false, ['ax', 'axe', 'axis']),
        new SuffixRule('sex', true, true, 'x'),
        new SuffixRule('sezz', true, false, 'z'),
        new SuffixRule('suae', false, true, 'eau'),
        new SuffixRule('see', true, true, 'ee'),
        new SuffixRule('segd', true, true, 'dge'),
        new SuffixRule('segatuo', true, true, 'outage'),
        new SuffixRule('sec', true, true, 'ce'),
        new SuffixRule('se', true, true, ['', 'e']),
        new SuffixRule('sutats', true, true, 'status'),
        new SuffixRule('s', true, true, ''),
        new SuffixRule('xuae', false, true, 'eau'),
        new SuffixRule('elpoep', true, true, 'person'),
    ];

    /** Reversed uninflected words: the lookup compares reversed lowercase tokens. */
    private static readonly UNINFLECTED_REVERSED: ReadonlySet<string> = new Set([
        '',
        'atad',
        'reed',
        'tnempiuqe',
        'kcabdeef',
        'hsif',
        'htlaeh',
        'yrotsih',
        'ofni',
        'noitamrofni',
        'yenom',
        'esoom',
        'seires',
        'peehs',
        'seiceps',
        'ciffart',
        'tfarcria',
        'erawdrah',
    ]);

    private static readonly VOWELS = 'aeiou';

    public pluralize(word: string): string[] {
        return EnglishInflector.inflectWith(word, EnglishInflector.PLURALIZE_RULES, 's');
    }

    public singularize(word: string): string[] {
        return EnglishInflector.inflectWith(word, EnglishInflector.SINGULARIZE_RULES, '');
    }

    private static getReplacedFormsOf(word: string, rule: SuffixRule): string[] {
        const suffixLength = rule.suffix.length;
        const base = word.slice(0, word.length - suffixLength);
        const isFirstCharacterUpper = EnglishInflector.isUpperCase(word.charAt(word.length - suffixLength));
        const replacements = typeof rule.replacement === 'string' ? [rule.replacement] : rule.replacement;

        return replacements.map((replacement) => {
            const resolvedReplacement = isFirstCharacterUpper ? EnglishInflector.upperFirst(replacement) : replacement;

            return `${base}${resolvedReplacement}`;
        });
    }

    private static inflectWith(word: string, rules: readonly SuffixRule[], fallbackSuffix: string): string[] {
        const lowerReversedWord = [...word].reverse().join('').toLowerCase();
        if (EnglishInflector.UNINFLECTED_REVERSED.has(lowerReversedWord)) {
            return [word];
        }
        for (const rule of rules) {
            if (!lowerReversedWord.startsWith(rule.suffix)) {
                continue;
            }
            if (!EnglishInflector.isNextCharacterAllowed(rule, lowerReversedWord)) {
                continue;
            }

            return EnglishInflector.getReplacedFormsOf(word, rule);
        }

        return [`${word}${fallbackSuffix}`];
    }

    private static isNextCharacterAllowed(rule: SuffixRule, lowerReversedWord: string): boolean {
        if (rule.suffix.length >= lowerReversedWord.length) {
            return true;
        }
        const nextCharacter = lowerReversedWord.charAt(rule.suffix.length);
        const nextCharacterIsVowel = EnglishInflector.VOWELS.includes(nextCharacter);
        if (!rule.allowsVowel && nextCharacterIsVowel) {
            return false;
        }
        if (!rule.allowsConsonant && !nextCharacterIsVowel) {
            return false;
        }

        return true;
    }

    private static isUpperCase(character: string): boolean {
        return character !== character.toLowerCase() && character === character.toUpperCase();
    }

    private static upperFirst(value: string): string {
        return value.charAt(0).toUpperCase() + value.slice(1);
    }
}
