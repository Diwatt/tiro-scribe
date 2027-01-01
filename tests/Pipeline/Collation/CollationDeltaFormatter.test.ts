import { SpeechTurn } from '@/Entity';
import {
    VariantReading,
    CollatedTranscript,
    CollatedTurn,
    CollationDeltaFormatter,
    ReferenceTurn,
    Track,
    WordVariant,
    TrackMode,
    TrackSignal,
    TurnAgreement,
} from '@/Pipeline';

const REFERENCE = 'whisper-large-v3-turbo-int8';

function collatedTurnOf(
    agreement: TurnAgreement,
    variantReadings: VariantReading[] = [],
    coverage: number | null = 0.5,
    confidence: number | null = null,
): CollatedTurn {
    return new CollatedTurn(
        new ReferenceTurn('t1', 0, 1000, 'texte reference', SpeechTurn.UNATTRIBUTED_SPEAKER_LABEL, null),
        [],
        variantReadings,
        [new TrackSignal('speech-transcriber', agreement, coverage, confidence)],
    );
}

function transcriptOf(
    turns: CollatedTurn[],
    tracks: Track[] = [new Track('speech-transcriber', TrackMode.Complete, [])],
): CollatedTranscript {
    return new CollatedTranscript(turns, REFERENCE, tracks, 'fr-FR');
}

describe('CollationDeltaFormatter', () => {
    it('returns no delta at all when no track spoke', () => {
        const silentTurn = new CollatedTurn(
            new ReferenceTurn('t1', 0, 1000, 'texte', SpeechTurn.UNATTRIBUTED_SPEAKER_LABEL, null),
            [],
            [],
            [],
        );

        expect(CollationDeltaFormatter.getText(transcriptOf([silentTurn]))).toBeNull();
    });

    it('emits the header alone when no turn diverges', () => {
        const collated = transcriptOf([collatedTurnOf(TurnAgreement.Agreed), collatedTurnOf(TurnAgreement.Agreed)]);

        const delta = CollationDeltaFormatter.getText(collated) as string;

        expect(delta.split('\n')).toHaveLength(1);
        expect(delta).toContain(`reference=${REFERENCE}`);
        expect(delta).toContain('turns=2 agreed=2 divergent=0 reference-only=0');
        expect(delta).toContain('tracks=speech-transcriber:complete');
    });

    it('bounds the divergent tokens of each divergent turn', () => {
        const variantReadings = [
            new VariantReading('un', [new WordVariant('speech-transcriber', 'deux')]),
            new VariantReading('trois', [new WordVariant('speech-transcriber', 'quatre')]),
            new VariantReading('cinq', [new WordVariant('speech-transcriber', 'six')]),
            new VariantReading('sept', [new WordVariant('speech-transcriber', 'huit')]),
            new VariantReading('neuf', [new WordVariant('speech-transcriber', 'dix')]),
            new VariantReading('onze', [new WordVariant('speech-transcriber', 'douze')]),
            new VariantReading('treize', [new WordVariant('speech-transcriber', 'quatorze')]),
        ];
        const collated = transcriptOf([collatedTurnOf(TurnAgreement.Divergent, variantReadings, 0.62, 0.91)]);

        const line = (CollationDeltaFormatter.getText(collated) as string).split('\n')[1] as string;

        expect(line).toContain('turn=t1 0-1000ms');
        expect(line).toContain('speech-transcriber:coverage=0.62,confidence=0.91');
        expect(line.split('delta=')[1]?.split(' ')).toHaveLength(CollationDeltaFormatter.MAX_VARIANT_READINGS);
        expect(line).toContain('un>deux');
        expect(line).not.toContain('treize');
    });

    it('hides the confidence when the track does not publish one', () => {
        const variantReadings = [new VariantReading('un', [new WordVariant('soda', 'deux')])];
        const collated = transcriptOf(
            [collatedTurnOf(TurnAgreement.Divergent, variantReadings, 0.62, null)],
            [new Track('soda', TrackMode.Partial, [])],
        );

        const delta = CollationDeltaFormatter.getText(collated) as string;

        expect(delta).toContain('tracks=soda:partial');
        expect(delta).not.toContain('confidence=');
    });

    it('renders a substitution with every variant, a deletion and an insertion', () => {
        const variantReadings = [
            new VariantReading('un', [
                new WordVariant('speech-transcriber', 'deux'),
                new WordVariant('soda', 'trois'),
            ]),
            new VariantReading('absent', []),
            new VariantReading(null, [new WordVariant('speech-transcriber', 'ajoute')]),
        ];
        const collated = transcriptOf([collatedTurnOf(TurnAgreement.Divergent, variantReadings)]);

        const delta = CollationDeltaFormatter.getText(collated) as string;

        expect(delta).toContain('delta=un>deux|trois -absent +ajoute');
    });

    it('writes an unknown coverage as n/a', () => {
        const variantReadings = [new VariantReading(null, [new WordVariant('speech-transcriber', 'un')])];
        const collated = transcriptOf([collatedTurnOf(TurnAgreement.Divergent, variantReadings, null)]);

        const delta = CollationDeltaFormatter.getText(collated) as string;

        expect(delta).toContain('coverage=n/a');
    });
});
