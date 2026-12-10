import { MeasuredSpeechEvidence } from '@/Entity/MeasuredSpeechEvidence';
import { SpeechTurn } from '@/Entity/SpeechTurn';
import {
    CollatedTranscript,
    CollatedTurn,
    DiarizationPolicy,
    LlmArbitrationClassifier,
    LlmArbitrationGrouper,
    LlmArbitrationMotive,
    LlmArbitrationRequestBuilder,
    Track,
    TrackMode,
    TrackSignal,
    TurnAgreement,
} from '@/Pipeline';

const policy = DiarizationPolicy.create();
const builder = new LlmArbitrationRequestBuilder(new LlmArbitrationClassifier(policy), new LlmArbitrationGrouper());

function turnOf(
    id: string,
    options: { confidence?: number; label?: string; purity?: number; text?: string } = {},
): SpeechTurn {
    const evidence =
        options.purity === undefined ? null : new MeasuredSpeechEvidence(options.purity, 1, 0);

    return new SpeechTurn(
        id,
        0,
        1_000,
        options.text ?? 'bonjour',
        options.label ?? 'patient',
        0.9,
        'fr',
        options.confidence ?? 1,
        0,
        evidence,
    );
}

function collatedOf(ids: readonly string[], divergentId: string): CollatedTranscript {
    const turns = ids.map(
        (id) =>
            new CollatedTurn(id, 0, 1_000, 'texte', [], [], 'patient', null, [
                new TrackSignal(
                    'speech-transcriber',
                    id === divergentId ? TurnAgreement.Divergent : TurnAgreement.ReferenceOnly,
                    id === divergentId ? 1 : null,
                    null,
                ),
            ]),
    );

    return new CollatedTranscript(turns, 'whisper', [new Track('speech-transcriber', TrackMode.Partial, [])], 'fr-FR');
}

describe(LlmArbitrationRequestBuilder, () => {
    it('returns no request without a turn', () => {
        expect(builder.build([], null, 'fr')).toEqual([]);
    });

    it('covers the whole transcript even when every turn is confident', () => {
        const turns = [turnOf('t1'), turnOf('t2')];

        const requests = builder.build(turns, null, 'fr');

        expect(requests).toHaveLength(1);
        expect(requests[0].turns.map((arbitrationTurn) => arbitrationTurn.turn.id)).toEqual(['t1', 't2']);
        expect(requests[0].turns.some((arbitrationTurn) => arbitrationTurn.isCandidate())).toBe(false);
    });

    it('carries the motive of each candidate turn', () => {
        const turns = ['t1', 't2', 't3', 't4', 't5'].map((id) => turnOf(id));
        turns[2] = turnOf('t3', { confidence: 0.2 });

        const requests = builder.build(turns, null, 'fr');

        expect(requests).toHaveLength(1);
        expect(
            requests[0].turns
                .filter((arbitrationTurn) => arbitrationTurn.isCandidate())
                .map((arbitrationTurn) => arbitrationTurn.turn.id),
        ).toEqual(['t3']);
        expect(requests[0].turns[2].motive).toBe(LlmArbitrationMotive.GrayBand);
    });

    it('filters the collation delta to the request turns', () => {
        const long = 'a'.repeat(700);
        const turns = Array.from({ length: 12 }, (_, index) => turnOf(`t${index}`, { text: long }));
        const collated = collatedOf(
            turns.map((turn) => turn.id),
            't11',
        );

        const requests = builder.build(turns, collated, 'fr');

        expect(requests.length).toBeGreaterThan(1);
        expect(requests[0].deltaText).toBeNull();
        expect(requests[requests.length - 1].deltaText).toContain('turn=t11');
    });

    it('takes the locale from the collated transcript when there is one', () => {
        const turns = [turnOf('t1', { confidence: 0.2 })];
        const collated = collatedOf(['t1'], 't1');

        const requests = builder.build(turns, collated, 'fr');

        expect(requests[0].locale).toBe('fr-FR');
    });

    it('falls back to the requested locale without a collated transcript', () => {
        const turns = [turnOf('t1', { confidence: 0.2 })];

        const requests = builder.build(turns, null, 'fr');

        expect(requests[0].locale).toBe('fr');
    });

    it('keeps the request turns in reading order', () => {
        const turns = Array.from({ length: 20 }, (_, index) => turnOf(`t${index}`));

        const requests = builder.build(turns, null, 'fr');

        for (const request of requests) {
            const starts = request.turns.map((arbitrationTurn) => Number(arbitrationTurn.turn.id.slice(1)));
            expect(starts).toEqual([...starts].sort((left, right) => left - right));
        }
    });
});
