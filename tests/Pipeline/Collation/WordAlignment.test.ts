import { SpeechWord } from 'on-device-speech';
import { ComparedWord, TrackWordInsertion, WordAlignment } from '@/Pipeline';

function nativeWordOf(text: string): SpeechWord {
    return new SpeechWord(text, 0, 100, 0.9);
}

function insertionOf(text: string): TrackWordInsertion {
    return new TrackWordInsertion(0, new ComparedWord(text, text, 'soda', null));
}

describe('WordAlignment', () => {
    it('returns the matched words and drops the unmatched positions', () => {
        const un = nativeWordOf('un');
        const alignment = new WordAlignment([un, null, nativeWordOf('trois')], [], 2);

        expect(alignment.getMatchedWords()).toEqual([un, { text: 'trois', startMs: 0, endMs: 100, confidence: 0.9 }]);
    });

    it('counts a matched word as track words', () => {
        expect(new WordAlignment([nativeWordOf('un')], [], 1).hasTrackWords()).toBe(true);
    });

    it('counts an excess word as track words', () => {
        expect(new WordAlignment([null], [insertionOf('deux')], 0).hasTrackWords()).toBe(true);
    });

    it('reports a silent alignment as having no track word', () => {
        expect(new WordAlignment([null, null], [], 0).hasTrackWords()).toBe(false);
    });
});
