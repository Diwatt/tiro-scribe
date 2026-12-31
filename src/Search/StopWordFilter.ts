import { InflectorResolver } from './Inflector/InflectorResolver';

/**
 * StopWordFilter - the grammatical words (articles, prepositions, pronouns,
 * conjunctions, auxiliary verbs) a lexical query never matches on: they carry
 * no theme and would rank almost every chunk. Tokens are lowercase and
 * diacritic-free, matching SearchTextTokenizer output.
 */
export class StopWordFilter {
    private static readonly STOP_WORDS_BY_LANGUAGE: ReadonlyMap<string, ReadonlySet<string>> = new Map([
        [
            'fr',
            new Set([
                'a', 'ai', 'alors', 'apres', 'as', 'au', 'aucun', 'aucune', 'aura', 'aurai', 'auraient', 'aurait',
                'auront', 'aussi', 'autre', 'autres', 'aux', 'avaient', 'avais', 'avait', 'avez', 'avons', 'ayant',
                'ayez', 'ayons', 'bien', 'car', 'ca', 'ce', 'ceci', 'cela', 'celle', 'celles', 'celui', 'ces', 'cet',
                'cette', 'ceux', 'chaque', 'chez', 'comme', 'contre', 'dans', 'de', 'deja', 'depuis', 'des', 'dont',
                'donc', 'du', 'elle', 'elles', 'en', 'encore', 'entre', 'es', 'est', 'et', 'etais', 'etait', 'etant',
                'ete', 'etes', 'etre', 'eue', 'eues', 'eux', 'eu', 'eus', 'eut', 'fut', 'furent', 'hors', 'ici',
                'il', 'ils', 'jamais', 'je', 'jusqu', 'la', 'laquelle', 'le', 'lequel', 'les', 'lesquelles', 'lesquels',
                'leur', 'leurs', 'lui', 'ma', 'mais', 'malgre', 'me', 'meme', 'memes', 'mes', 'moi', 'moins', 'mon',
                'nos', 'notre', 'nous', 'on', 'or', 'ou', 'oui', 'par', 'parmi', 'pas', 'pendant', 'peu',
                'plus', 'point', 'pour', 'pourquoi', 'puis', 'quand', 'que', 'quel', 'quelle', 'quelles', 'quelque',
                'quelques', 'quels', 'qui', 'quoi', 'rien', 'sa', 'sans', 'se', 'selon', 'sera', 'serai', 'seraient',
                'serait', 'seront', 'ses', 'si', 'soi', 'soient', 'soit', 'sommes', 'son', 'sont', 'sous', 'soyons',
                'suis', 'sur', 'ta', 'te', 'tel', 'telle', 'tes', 'toi', 'ton', 'toujours', 'tous', 'tout', 'toute',
                'toutes', 'tres', 'trop', 'tu', 'un', 'une', 'vers', 'voici', 'voila', 'vos', 'votre', 'vous', 'y',
            ]),
        ],
        [
            'en',
            new Set([
                'about', 'above', 'across', 'after', 'again', 'against', 'all', 'also', 'am', 'an', 'and', 'another',
                'any', 'are', 'aren', 'as', 'at', 'be', 'because', 'been', 'before', 'being', 'below', 'between',
                'both', 'but', 'by', 'can', 'could', 'couldn', 'did', 'didn', 'do', 'does', 'doesn', 'doing', 'don',
                'done', 'down', 'during', 'each', 'either', 'even', 'ever', 'every', 'few', 'for', 'from', 'had',
                'hadn', 'has', 'hasn', 'have', 'haven', 'having', 'he', 'her', 'here', 'hers', 'him', 'his', 'how',
                'however', 'i', 'if', 'in', 'into', 'is', 'isn', 'it', 'its', 'just', 'many', 'may', 'me', 'might',
                'mine', 'more', 'most', 'much', 'must', 'my', 'neither', 'never', 'no', 'nor', 'not', 'now', 'of',
                'off', 'on', 'once', 'only', 'or', 'other', 'others', 'our', 'ours', 'out', 'over', 'own', 'same',
                'shall', 'she', 'should', 'shouldn', 'so', 'some', 'still', 'such', 'than', 'that', 'the', 'their',
                'theirs', 'them', 'then', 'there', 'these', 'they', 'this', 'those', 'through', 'to', 'too',
                'under', 'until', 'up', 'upon', 'us', 'very', 'was', 'wasn', 'we', 'were', 'weren', 'what', 'when',
                'where', 'which', 'while', 'who', 'whom', 'whose', 'why', 'will', 'with', 'within', 'without',
                'won', 'would', 'wouldn', 'yes', 'yet', 'you', 'your', 'yours',
            ]),
        ],
        [
            'es',
            new Set([
                'a', 'al', 'algo', 'algun', 'alguna', 'algunas', 'algunos', 'aquel', 'aquella', 'aun', 'aunque',
                'bajo', 'con', 'contra', 'cual', 'cuales', 'cuando', 'de', 'del', 'desde', 'donde', 'durante', 'e',
                'el', 'ella', 'ellas', 'ellos', 'en', 'entre', 'era', 'eran', 'es', 'esa', 'esas', 'ese', 'eso',
                'esos', 'esta', 'estaba', 'estaban', 'estais', 'estamos', 'estan', 'estar', 'estas', 'este', 'esto',
                'estos', 'fue', 'fueron', 'fui', 'ha', 'habeis', 'habia', 'habian', 'han', 'has', 'hasta', 'hay',
                'he', 'hemos', 'hacia', 'la', 'las', 'le', 'les', 'lo', 'los', 'mas', 'me', 'menos', 'mi', 'mis',
                'misma', 'mismo', 'mucho', 'nada', 'ni', 'ningun', 'ninguna', 'no', 'nos', 'nosotros', 'nuestro',
                'nuestra', 'nunca', 'o', 'os', 'otra', 'otro', 'otros', 'para', 'pero', 'poco', 'por', 'que',
                'quien', 'quienes', 'se', 'segun', 'ser', 'si', 'siempre', 'sin', 'sino', 'sobre', 'solo', 'son',
                'su', 'sus', 'tambien', 'tan', 'tanto', 'te', 'tener', 'tiene', 'tienen', 'toda', 'todas', 'todo',
                'todos', 'tu', 'tus', 'u', 'un', 'una', 'unas', 'uno', 'unos', 'y', 'ya', 'yo',
            ]),
        ],
        [
            'de',
            new Set([
                'aber', 'alle', 'allem', 'allen', 'aller', 'alles', 'als', 'am', 'an', 'auch', 'auf', 'aus', 'bei',
                'bin', 'bist', 'da', 'dann', 'das', 'dass', 'dein', 'deine', 'dem', 'den', 'denn', 'der', 'des',
                'dich', 'die', 'dies', 'diese', 'diesem', 'diesen', 'dieser', 'dieses', 'dir', 'doch', 'dort',
                'du', 'durch', 'ein', 'eine', 'einem', 'einen', 'einer', 'eines', 'er', 'es', 'euch', 'euer', 'eure',
                'fur', 'gegen', 'gibt', 'habe', 'haben', 'hat', 'hatte', 'hatten', 'hast', 'hier', 'ich', 'ihm',
                'ihn', 'ihnen', 'ihr', 'ihre', 'im', 'in', 'ist', 'ja', 'jede', 'jeden', 'jeder', 'jedes', 'jene',
                'kann', 'kein', 'keine', 'keinen', 'keiner', 'konnen', 'mag', 'man', 'mehr', 'mein', 'meine', 'mir',
                'mit', 'mochten', 'muss', 'mussen', 'nach', 'nicht', 'noch', 'nur', 'ob', 'oder', 'ohne', 'schon',
                'sehr', 'seid', 'sein', 'seine', 'seit', 'sich', 'sie', 'sind', 'so', 'soll', 'sollen', 'sondern',
                'uber', 'um', 'und', 'uns', 'unser', 'unsere', 'unter', 'vom', 'von', 'vor', 'war', 'waren',
                'warum', 'was', 'wenn', 'wer', 'werden', 'wie', 'wieder', 'will', 'wir', 'wird', 'wo', 'wollen',
                'wurde', 'wurden', 'zu', 'zum', 'zur',
            ]),
        ],
    ]);

    public static isStopWord(token: string, languageTag: string): boolean {
        return StopWordFilter.getStopWords(languageTag).has(token);
    }

    /** The tokens without any stop word; the original tokens when every one is one. */
    public static withoutStopWords(tokens: readonly string[], languageTag: string): string[] {
        const stopWords = StopWordFilter.getStopWords(languageTag);
        const significantTokens = tokens.filter((token) => !stopWords.has(token));
        if (significantTokens.length === 0) {
            return [...tokens];
        }

        return significantTokens;
    }

    private static getStopWords(languageTag: string): ReadonlySet<string> {
        const primaryLanguageTag = languageTag.slice(0, 2).toLowerCase();
        const frenchStopWords = StopWordFilter.STOP_WORDS_BY_LANGUAGE.get(
            InflectorResolver.DEFAULT_LANGUAGE_TAG,
        ) as ReadonlySet<string>;

        return StopWordFilter.STOP_WORDS_BY_LANGUAGE.get(primaryLanguageTag) ?? frenchStopWords;
    }
}
