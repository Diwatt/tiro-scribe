import { MeasuredSpeechEvidence } from '@/Entity/MeasuredSpeechEvidence';
import { SpeechTurn } from '@/Entity/SpeechTurn';
import {
    LlmArbitrationClassifier,
    LlmArbitrationGrouper,
    LlmArbitrationRequestBuilder,
    CollatedTranscript,
    CollatedTurn,
    DiarizationPolicy,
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
    it('returns no request when no turn is uncertain', () => {
        const turns = [turnOf('t1'), turnOf('t2')];

        expect(builder.build(turns, null, 'fr')).toEqual([]);
    });

    it('carries the candidates, their turns and the motive of each request', () => {
        const turns = ['t1', 't2', 't3', 't4', 't5'].map((id) => turnOf(id));
        turns[2] = turnOf('t3', { confidence: 0.2 });

        const requests = builder.build(turns, null, 'fr');

        expect(requests).toHaveLength(1);
        expect(requests[0].turns.map((turn) => turn.id)).toEqual(['t1', 't2', 't3', 't4', 't5']);
        expect(requests[0].candidates.map((candidate) => candidate.turn.id)).toEqual(['t3']);
    });

    it('filters the collation delta to the request turns', () => {
        const turns = Array.from({ length: 20 }, (_, index) => turnOf(`t${index}`));
        turns[1] = turnOf('t1', { confidence: 0.2 });
        turns[16] = turnOf('t16', { confidence: 0.2 });
        const collated = collatedOf(turns.map((turn) => turn.id), 't16');

        const requests = builder.build(turns, collated, 'fr');

        expect(requests[0].deltaText).toBeNull();
        expect(requests[1].deltaText).toContain('turn=t16');
        expect(requests[1].deltaText).not.toContain('turn=t1 ');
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

    it('keeps the requests and their turns in reading order', () => {
        const turns = Array.from({ length: 20 }, (_, index) => turnOf(`t${index}`));
        turns[1] = turnOf('t1', { confidence: 0.2 });
        turns[16] = turnOf('t16', { confidence: 0.2 });

        const requests = builder.build(turns, null, 'fr');

        for (const request of requests) {
            const starts = request.turns.map((turn) => Number(turn.id.slice(1)));
            expect(starts).toEqual([...starts].sort((left, right) => left - right));
        }
        expect(requests[0].turns[0].id).toBe('t0');
        expect(requests[1].candidates[0].turn.id).toBe('t16');
    });
});
