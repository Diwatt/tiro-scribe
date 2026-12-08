import type { SpeechWord } from 'on-device-speech';

/**
 * ComparedWord - one word of the alignment: the surface text read, the
 * normalized form the comparison uses, and the track word it came from (null
 * for a reference word). A track word carrying spaces breaks into one compared
 * word per word, all sharing the same bounds. Never an ASR token: the decoding
 * token is the model's unit, this one is the word the collation compares.
 */
export class ComparedWord {
    public constructor(
        public readonly text: string,
        public readonly normalized: string,
        public readonly sourceId: string,
        public readonly sourceWord: SpeechWord | null,
    ) {}
}
