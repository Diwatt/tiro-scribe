import { SpeechWord } from 'on-device-speech';
import { ComparedWord, Track, TrackMode, TrackWordInsertion, TurnAgreement, WordAlignment } from '@/Pipeline';
import { TrackSignal } from '@/Pipeline/Collation/Value/TrackSignal';

function trackOf(mode: TrackMode): Track {
    return new Track('speech-transcriber', mode, []);
}

function wordAt(confidence: number): SpeechWord {
    return new SpeechWord('un', 0, 100, confidence);
}

describe('TrackSignal', () => {
    it('reports an agreed track with its coverage and confidence', () => {
        const alignment = new WordAlignment([wordAt(0.8), wordAt(0.6)], [], 2);

        const signal = TrackSignal.measure(trackOf(TrackMode.Complete), alignment, [wordAt(0.8), wordAt(0.6)]);

        expect(signal.sourceId).toBe('speech-transcriber');
        expect(signal.agreement).toBe(TurnAgreement.Agreed);
        expect(signal.coverage).toBe(1);
        expect(signal.confidenceMean).toBeCloseTo(0.7, 5);
    });

    it('reports a divergent track', () => {
        const alignment = new WordAlignment([wordAt(0.8), null], [], 1);

        expect(TrackSignal.measure(trackOf(TrackMode.Complete), alignment, [wordAt(0.8)]).agreement).toBe(
            TurnAgreement.Divergent,
        );
    });

    it('hides the confidence of a partial track', () => {
        const alignment = new WordAlignment([wordAt(0.8)], [], 1);

        expect(TrackSignal.measure(trackOf(TrackMode.Partial), alignment, [wordAt(0.8)]).confidenceMean).toBeNull();
    });

    it('reports a track that said nothing', () => {
        const alignment = new WordAlignment([null], [], 0);

        const signal = TrackSignal.measure(trackOf(TrackMode.Complete), alignment, []);

        expect(signal.agreement).toBe(TurnAgreement.ReferenceOnly);
        expect(signal.coverage).toBeNull();
        expect(signal.confidenceMean).toBeNull();
    });

    it('reports no coverage when the reference has no word', () => {
        const alignment = new WordAlignment([], [], 0);

        expect(TrackSignal.measure(trackOf(TrackMode.Complete), alignment, [wordAt(0.8)]).coverage).toBeNull();
    });

    it('reports a zero coverage when the track replaced everything', () => {
        const insertion = new TrackWordInsertion(0, new ComparedWord('les', 'les', 'soda', null));
        const alignment = new WordAlignment([null], [insertion], 0);

        expect(TrackSignal.measure(trackOf(TrackMode.Complete), alignment, [wordAt(0.8)]).coverage).toBe(0);
    });
});
