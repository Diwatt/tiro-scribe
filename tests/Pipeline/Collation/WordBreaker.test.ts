import { SpeechWord } from 'on-device-speech';
import { Container } from '@/Core/Container';
import { WordBreaker } from '@/Pipeline';

describe('WordBreaker', () => {
    it('splits on punctuation and apostrophes, keeping accents in the surface text', () => {
        const words = Container.get(WordBreaker).getWordsOf("L'honneur d'être, ta première saison.", 'whisper', null);

        expect(words.map((word) => word.text)).toEqual(['L', 'honneur', 'd', 'être', 'ta', 'première', 'saison']);
        expect(words.map((word) => word.normalized)).toEqual(['l', 'honneur', 'd', 'etre', 'ta', 'premiere', 'saison']);
        expect(words[0]?.sourceId).toBe('whisper');
        expect(words[0]?.sourceWord).toBeNull();
    });

    it('counts the words by the same word definition', () => {
        expect(Container.get(WordBreaker).countWords("L'honneur d'être, ta première saison.")).toBe(7);
        expect(Container.get(WordBreaker).countWords(' ,.!? ')).toBe(0);
    });

    it('returns no word for a text without letters or digits', () => {
        expect(Container.get(WordBreaker).getWordsOf(' ,.!? ', 'whisper', null)).toEqual([]);
    });

    it('keeps the words of any script and the French ligature', () => {
        const words = Container.get(WordBreaker).getWordsOf('le cœur Иван Ωmega', 'whisper', null);

        expect(words.map((word) => word.text)).toEqual(['le', 'cœur', 'Иван', 'Ωmega']);
        expect(words.map((word) => word.normalized)).toEqual(['le', 'cœur', 'иван', 'ωmega']);
    });

    it('breaks a native word carrying spaces into words sharing its bounds', () => {
        const sourceWord = new SpeechWord(', on se', 10560, 11200, 0);
        const words = Container.get(WordBreaker).getWordsOf(sourceWord.text, 'soda', sourceWord);

        expect(words.map((word) => word.text)).toEqual(['on', 'se']);
        expect(words.every((word) => word.sourceWord === sourceWord)).toBe(true);
    });
});
