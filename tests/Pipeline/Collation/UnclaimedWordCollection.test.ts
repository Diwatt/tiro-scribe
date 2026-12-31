import { SpeechStatement, SpeechWord } from 'on-device-speech';
import { SpeechTurn } from '@/Entity';
import { Track, TrackMode, UnclaimedWordCollection } from '@/Pipeline';

function turnOf(startTime: number, endTime: number): SpeechTurn {
    return new SpeechTurn('t1', startTime, endTime, '', SpeechTurn.UNATTRIBUTED_SPEAKER_LABEL, 0.9);
}

function streamOf(words: SpeechWord[]): UnclaimedWordCollection {
    return UnclaimedWordCollection.forTrack(new Track('soda', TrackMode.Partial, [new SpeechStatement('', 0, 0, words)]));
}

describe('UnclaimedWordCollection', () => {
    it('yields the words whose span reaches the turn window and its margin', () => {
        const unclaimedTrackWords = streamOf([
            new SpeechWord('un', 0, 300, 0),
            new SpeechWord('deux', 300, 900, 0),
            new SpeechWord('trois', 900, 1400, 0),
            new SpeechWord('quatre', 1400, 2000, 0),
        ]);

        expect(unclaimedTrackWords.findNear(turnOf(0, 1000)).map((word) => word.text)).toEqual(['un', 'deux', 'trois', 'quatre']);
    });

    it('stops at the end of the window', () => {
        const unclaimedTrackWords = streamOf([new SpeechWord('un', 0, 300, 0), new SpeechWord('tard', 9000, 9500, 0)]);

        expect(unclaimedTrackWords.findNear(turnOf(0, 1000)).map((word) => word.text)).toEqual(['un']);
    });

    it('never yields a claimed word again', () => {
        const un = new SpeechWord('un', 0, 300, 0);
        const deux = new SpeechWord('deux', 300, 900, 0);
        const unclaimedTrackWords = streamOf([un, deux]);

        unclaimedTrackWords.claim([un]);

        expect(unclaimedTrackWords.findNear(turnOf(0, 1000)).map((word) => word.text)).toEqual(['deux']);
    });

    it('keeps an unclaimed word available for the next turn', () => {
        const un = new SpeechWord('un', 0, 300, 0);
        const deux = new SpeechWord('deux', 300, 900, 0);
        const unclaimedTrackWords = streamOf([un, deux]);

        unclaimedTrackWords.findNear(turnOf(0, 400)).map((word) => word.text);
        unclaimedTrackWords.claim([un]);

        expect(unclaimedTrackWords.findNear(turnOf(400, 1000)).map((word) => word.text)).toEqual(['deux']);
    });
});
