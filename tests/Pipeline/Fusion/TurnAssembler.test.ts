import { SpeechWord } from 'on-device-speech';
import { ComparedWord, Track, TrackMode, TrackWordInsertion, WordAlignment } from '@/Pipeline';
import { TurnAssembler } from '@/Pipeline/Fusion/TurnAssembler';

function wordOf(text: string): ComparedWord {
    return new ComparedWord(text, text.toLowerCase(), 'whisper', null);
}

function nativeWordOf(text: string, startMs: number, confidence: number = 0.9): SpeechWord {
    return new SpeechWord(text, startMs, startMs + 100, confidence);
}

function trackOf(sourceId: string, mode: TrackMode = TrackMode.Complete): Track {
    return new Track(sourceId, mode, []);
}

describe('TurnAssembler', () => {
    it('dates a word with the first track that matched it', () => {
        const assembler = TurnAssembler.forWords([wordOf('un')]);

        assembler.addAlignment(trackOf('first'), new WordAlignment([nativeWordOf('un', 0)], [], 1));
        assembler.addAlignment(trackOf('second'), new WordAlignment([nativeWordOf('un', 500)], [], 1));

        expect(assembler.getWords()[0]?.sourceId).toBe('first');
        expect(assembler.getWords()[0]?.startMs).toBe(0);
        expect(assembler.getDivergentWordsOf('whisper')).toHaveLength(0);
    });

    it('hides the confidence of a partial track', () => {
        const assembler = TurnAssembler.forWords([wordOf('un')]);

        assembler.addAlignment(
            trackOf('soda', TrackMode.Partial),
            new WordAlignment([nativeWordOf('un', 0)], [], 1),
        );

        expect(assembler.getWords()[0]?.confidence).toBeNull();
    });

    it('flags nothing when the track brought no word', () => {
        const assembler = TurnAssembler.forWords([wordOf('un'), wordOf('deux')]);

        assembler.addAlignment(trackOf('soda'), new WordAlignment([null, null], [], 0));

        expect(assembler.getDivergentWordsOf('whisper')).toHaveLength(0);
    });

    it('flags the reference words a speaking track did not match', () => {
        const assembler = TurnAssembler.forWords([wordOf('un'), wordOf('deux')]);

        assembler.addAlignment(trackOf('soda'), new WordAlignment([nativeWordOf('un', 0), null], [], 1));

        const divergentWords = assembler.getDivergentWordsOf('whisper');

        expect(divergentWords).toHaveLength(1);
        expect(divergentWords[0]?.reference?.text).toBe('deux');
        expect(divergentWords[0]?.variants).toHaveLength(0);
    });

    it('attaches an excess track word to the reference word it replaces', () => {
        const assembler = TurnAssembler.forWords([wordOf('un'), wordOf('deux')]);
        const alignment = new WordAlignment([nativeWordOf('un', 0), null], [new TrackWordInsertion(1, wordOf('les'))], 1);

        assembler.addAlignment(trackOf('soda'), alignment);

        const divergentWords = assembler.getDivergentWordsOf('whisper');

        expect(divergentWords).toHaveLength(1);
        expect(divergentWords[0]?.reference?.text).toBe('deux');
        expect(divergentWords[0]?.variants.map((variant) => variant.text)).toEqual(['les']);
        expect(divergentWords[0]?.variants[0]?.sourceId).toBe('soda');
    });

    it('trails the excess words when every reference word is matched', () => {
        const assembler = TurnAssembler.forWords([wordOf('un')]);
        const alignment = new WordAlignment([nativeWordOf('un', 0)], [new TrackWordInsertion(1, wordOf('deux'))], 1);

        assembler.addAlignment(trackOf('soda'), alignment);

        const divergentWords = assembler.getDivergentWordsOf('whisper');

        expect(divergentWords).toHaveLength(1);
        expect(divergentWords[0]?.reference).toBeNull();
        expect(divergentWords[0]?.variants.map((variant) => variant.text)).toEqual(['deux']);
    });

    it('reports the reference text of every word, dated or not', () => {
        const assembler = TurnAssembler.forWords([wordOf('un'), wordOf('deux')]);

        assembler.addAlignment(trackOf('soda'), new WordAlignment([nativeWordOf('un', 0), null], [], 1));

        expect(assembler.getWords().map((word) => word.text)).toEqual(['un', 'deux']);
        expect(assembler.getWords()[1]?.sourceId).toBeNull();
    });
});
