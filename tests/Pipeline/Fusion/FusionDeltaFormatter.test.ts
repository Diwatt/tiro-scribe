import { SpeechTurn } from '@/Entity';
import {
    DivergentWord,
    FusionTranscript,
    FusionTurn,
    FusionDeltaFormatter,
    Track,
    TrackWord,
    TrackMode,
    TrackSignal,
    TurnAgreement,
} from '@/Pipeline';

const REFERENCE = 'whisper-large-v3-turbo-int8';

function fusedTurnOf(
    agreement: TurnAgreement,
    divergentWords: DivergentWord[] = [],
    coverage: number | null = 0.5,
    confidence: number | null = null,
): FusionTurn {
    return new FusionTurn(
        't1',
        0,
        1000,
        'texte reference',
        [],
        divergentWords,
        SpeechTurn.UNATTRIBUTED_SPEAKER_LABEL,
        null,
        [new TrackSignal('speech-transcriber', agreement, coverage, confidence)],
    );
}

function transcriptOf(
    turns: FusionTurn[],
    tracks: Track[] = [new Track('speech-transcriber', TrackMode.Complete, [])],
): FusionTranscript {
    return new FusionTranscript(turns, REFERENCE, tracks, 'fr-FR');
}

describe('FusionDeltaFormatter', () => {
    it('returns no delta at all when no track spoke', () => {
        const silentTurn = new FusionTurn('t1', 0, 1000, 'texte', [], [], SpeechTurn.UNATTRIBUTED_SPEAKER_LABEL, null, []);

        expect(FusionDeltaFormatter.getTextOf(transcriptOf([silentTurn]))).toBeNull();
    });

    it('emits the header alone when no turn diverges', () => {
        const fused = transcriptOf([fusedTurnOf(TurnAgreement.Agreed), fusedTurnOf(TurnAgreement.Agreed)]);

        const delta = FusionDeltaFormatter.getTextOf(fused) as string;

        expect(delta.split('\n')).toHaveLength(1);
        expect(delta).toContain(`reference=${REFERENCE}`);
        expect(delta).toContain('turns=2 agreed=2 divergent=0 reference-only=0');
        expect(delta).toContain('tracks=speech-transcriber:complete');
    });

    it('bounds the divergent tokens of each divergent turn', () => {
        const divergentWords = [
            new DivergentWord(new TrackWord(REFERENCE, 'un'), [new TrackWord('speech-transcriber', 'deux')]),
            new DivergentWord(new TrackWord(REFERENCE, 'trois'), [new TrackWord('speech-transcriber', 'quatre')]),
            new DivergentWord(new TrackWord(REFERENCE, 'cinq'), [new TrackWord('speech-transcriber', 'six')]),
            new DivergentWord(new TrackWord(REFERENCE, 'sept'), [new TrackWord('speech-transcriber', 'huit')]),
            new DivergentWord(new TrackWord(REFERENCE, 'neuf'), [new TrackWord('speech-transcriber', 'dix')]),
            new DivergentWord(new TrackWord(REFERENCE, 'onze'), [new TrackWord('speech-transcriber', 'douze')]),
            new DivergentWord(new TrackWord(REFERENCE, 'treize'), [new TrackWord('speech-transcriber', 'quatorze')]),
        ];
        const fused = transcriptOf([fusedTurnOf(TurnAgreement.Divergent, divergentWords, 0.62, 0.91)]);

        const line = (FusionDeltaFormatter.getTextOf(fused) as string).split('\n')[1] as string;

        expect(line).toContain('turn=t1 0-1000ms');
        expect(line).toContain('speech-transcriber:coverage=0.62,confidence=0.91');
        expect(line.split('delta=')[1]?.split(' ')).toHaveLength(FusionDeltaFormatter.MAX_DIVERGENT_WORDS);
        expect(line).toContain('un>deux');
        expect(line).not.toContain('treize');
    });

    it('hides the confidence when the track does not publish one', () => {
        const divergentWords = [new DivergentWord(new TrackWord(REFERENCE, 'un'), [new TrackWord('soda', 'deux')])];
        const fused = transcriptOf(
            [fusedTurnOf(TurnAgreement.Divergent, divergentWords, 0.62, null)],
            [new Track('soda', TrackMode.Partial, [])],
        );

        const delta = FusionDeltaFormatter.getTextOf(fused) as string;

        expect(delta).toContain('tracks=soda:partial');
        expect(delta).not.toContain('confidence=');
    });

    it('renders a substitution with every variant, a deletion and an insertion', () => {
        const divergentWords = [
            new DivergentWord(new TrackWord(REFERENCE, 'un'), [
                new TrackWord('speech-transcriber', 'deux'),
                new TrackWord('soda', 'trois'),
            ]),
            new DivergentWord(new TrackWord(REFERENCE, 'absent'), []),
            new DivergentWord(null, [new TrackWord('speech-transcriber', 'ajoute')]),
        ];
        const fused = transcriptOf([fusedTurnOf(TurnAgreement.Divergent, divergentWords)]);

        const delta = FusionDeltaFormatter.getTextOf(fused) as string;

        expect(delta).toContain('delta=un>deux|trois -absent +ajoute');
    });

    it('writes an unknown coverage as n/a', () => {
        const divergentWords = [new DivergentWord(null, [new TrackWord('speech-transcriber', 'un')])];
        const fused = transcriptOf([fusedTurnOf(TurnAgreement.Divergent, divergentWords, null)]);

        const delta = FusionDeltaFormatter.getTextOf(fused) as string;

        expect(delta).toContain('coverage=n/a');
    });
});
