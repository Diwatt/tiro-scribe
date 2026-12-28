/**
 * SuffixRule - one reversed-suffix English inflection rule: the suffix a word
 * may end with (reversed), the preceding-letter constraints and the replacement
 * suffix(es) to append to the remaining base.
 */
export class SuffixRule {
    public constructor(
        public readonly suffix: string,
        public readonly allowsVowel: boolean,
        public readonly allowsConsonant: boolean,
        public readonly replacement: string | readonly string[],
    ) {}
}
