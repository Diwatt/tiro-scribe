import { SpeechWord } from 'on-device-speech';
import { Container } from '@/Core/Container';
import { ComparedWord, WordAligner } from '@/Pipeline';

function wordOf(text: string, sourceWord: SpeechWord | null = null): ComparedWord {
    return new ComparedWord(text, text.toLowerCase(), 'whisper', sourceWord);
}

function nativeWordOf(text: string): SpeechWord {
    return new SpeechWord(text, 0, 100, 0.5);
}

describe('WordAligner', () => {
    it('matches every word of an identical track', () => {
        const alignment = Container.get(WordAligner).align(
            [wordOf('un'), wordOf('deux'), wordOf('trois')],
            [wordOf('un', nativeWordOf('un')), wordOf('deux', nativeWordOf('deux')), wordOf('trois', nativeWordOf('trois'))],
        );

        expect(alignment.nbMatched).toBe(3);
        expect(alignment.insertions).toHaveLength(0);
        expect(alignment.matches).toHaveLength(3);
        expect(alignment.getMatchedWords()).toHaveLength(3);
    });

    it('carries the native word of a match', () => {
        const nativeWord = nativeWordOf('un');
        const alignment = Container.get(WordAligner).align([wordOf('un')], [wordOf('un', nativeWord)]);

        expect(alignment.matches[0]).toBe(nativeWord);
    });

    it('anchors a substituted word on the reference position it replaces', () => {
        const alignment = Container.get(WordAligner).align(
            [wordOf('un'), wordOf('deux'), wordOf('trois')],
            [wordOf('un'), wordOf('les'), wordOf('trois')],
        );

        expect(alignment.nbMatched).toBe(2);
        expect(alignment.matches[1]).toBeNull();
        expect(alignment.insertions).toHaveLength(1);
        expect(alignment.insertions[0]?.referenceIndex).toBe(1);
        expect(alignment.insertions[0]?.word.text).toBe('les');
    });

    it('reports a word the reference does not have at all', () => {
        const alignment = Container.get(WordAligner).align([wordOf('un')], [wordOf('deux')]);

        expect(alignment.nbMatched).toBe(0);
        expect(alignment.matches[0]).toBeNull();
        expect(alignment.insertions[0]?.referenceIndex).toBe(0);
    });

    it('trails the words that follow every reference word', () => {
        const alignment = Container.get(WordAligner).align([wordOf('un')], [wordOf('un'), wordOf('deux')]);

        expect(alignment.nbMatched).toBe(1);
        expect(alignment.insertions).toHaveLength(1);
        expect(alignment.insertions[0]?.referenceIndex).toBe(1);
    });

    it('leaves every reference word unmatched against an empty track', () => {
        const alignment = Container.get(WordAligner).align([wordOf('un'), wordOf('deux')], []);

        expect(alignment.nbMatched).toBe(0);
        expect(alignment.matches).toEqual([null, null]);
        expect(alignment.insertions).toHaveLength(0);
    });
});
