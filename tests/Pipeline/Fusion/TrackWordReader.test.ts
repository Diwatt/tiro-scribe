import { SpeechStatement, SpeechWord } from 'on-device-speech';
import { SpeechTurn } from '@/Entity';
import { Track, TrackMode, TrackWordReader } from '@/Pipeline';

function turnOf(startTime: number, endTime: number): SpeechTurn {
    return new SpeechTurn('t1', startTime, endTime, '', SpeechTurn.UNATTRIBUTED_SPEAKER_LABEL, 0.9);
}

function streamOf(words: SpeechWord[]): TrackWordReader {
    return TrackWordReader.forTrack(new Track('soda', TrackMode.Partial, [new SpeechStatement('', 0, 0, words)]));
}

describe('TrackWordReader', () => {
    it('yields the words whose span reaches the turn window and its margin', () => {
        const stream = streamOf([
            new SpeechWord('un', 0, 300, 0),
            new SpeechWord('deux', 300, 900, 0),
            new SpeechWord('trois', 900, 1400, 0),
            new SpeechWord('quatre', 1400, 2000, 0),
        ]);

        expect(stream.read(turnOf(0, 1000)).map((word) => word.text)).toEqual(['un', 'deux', 'trois', 'quatre']);
    });

    it('stops at the end of the window', () => {
        const stream = streamOf([new SpeechWord('un', 0, 300, 0), new SpeechWord('tard', 9000, 9500, 0)]);

        expect(stream.read(turnOf(0, 1000)).map((word) => word.text)).toEqual(['un']);
    });

    it('never yields a consumed word again', () => {
        const un = new SpeechWord('un', 0, 300, 0);
        const deux = new SpeechWord('deux', 300, 900, 0);
        const stream = streamOf([un, deux]);

        stream.consume([un]);

        expect(stream.read(turnOf(0, 1000)).map((word) => word.text)).toEqual(['deux']);
    });

    it('keeps an unconsumed word available for the next turn', () => {
        const un = new SpeechWord('un', 0, 300, 0);
        const deux = new SpeechWord('deux', 300, 900, 0);
        const stream = streamOf([un, deux]);

        stream.read(turnOf(0, 400)).map((word) => word.text);
        stream.consume([un]);

        expect(stream.read(turnOf(400, 1000)).map((word) => word.text)).toEqual(['deux']);
    });
});
