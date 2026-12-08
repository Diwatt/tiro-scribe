import { SpeechStatement, SpeechWord } from 'on-device-speech';
import { Container } from '@/Core/Container';
import { SpeechTurn } from '@/Entity';
import {
    CollatedTranscript,
    CollationRequest,
    Track,
    TrackMode,
    TranscriptCollator,
    TurnAgreement,
} from '@/Pipeline';

const REFERENCE = 'whisper-large-v3-turbo-int8';
const NATIVE = 'speech-transcriber';
const SECOND_NATIVE = 'soda';

function whisperTurnOf(id: string, startTime: number, endTime: number, text: string): SpeechTurn {
    return new SpeechTurn(id, startTime, endTime, text, SpeechTurn.UNATTRIBUTED_SPEAKER_LABEL, 0.9);
}

function nativeWordOf(text: string, startMs: number, endMs: number, confidence: number = 0): SpeechWord {
    return new SpeechWord(text, startMs, endMs, confidence);
}

function nativeStatementOf(text: string, startMs: number, endMs: number, words: SpeechWord[]): SpeechStatement {
    return new SpeechStatement(text, startMs, endMs, words);
}

function trackOf(sourceId: string, statements: SpeechStatement[], mode: TrackMode = TrackMode.Complete): Track {
    return new Track(sourceId, mode, statements);
}

function requestOf(whisperTurns: SpeechTurn[], tracks: Track[]): CollationRequest {
    return new CollationRequest(whisperTurns, REFERENCE, tracks, 'fr-FR');
}

function divergenceOf(turn: CollatedTranscript['turns'][number]): string[] {
    return turn.variantReadings.map(
        (token) =>
            `${token.referenceText ?? '-'}>${token.variants.map((variant) => `${variant.sourceId}=${variant.text}`).join('|')}`,
    );
}

describe('TranscriptCollator', () => {
    it('collates an identical track into an agreed turn', () => {
        const whisper = [whisperTurnOf('t1', 0, 1200, 'Bonjour le monde')];
        const native = [
            nativeStatementOf('Bonjour le monde', 0, 1200, [
                nativeWordOf('Bonjour', 0, 400, 0.9),
                nativeWordOf('le', 400, 560, 0.8),
                nativeWordOf('monde', 560, 1200, 0.7),
            ]),
        ];

        const collated = Container.get(TranscriptCollator).collate(requestOf(whisper, [trackOf(NATIVE, native)]));
        const turn = collated.turns[0] as CollatedTranscript['turns'][number];

        expect(turn.getAgreement()).toBe(TurnAgreement.Agreed);
        expect(turn.text).toBe('Bonjour le monde');
        expect(turn.words).toHaveLength(3);
        expect(turn.words[0]?.sourceId).toBe(NATIVE);
        expect(turn.words[0]?.startMs).toBe(0);
        expect(turn.words[0]?.endMs).toBe(400);
        expect(turn.words[0]?.confidence).toBeCloseTo(0.9, 5);
        expect(turn.signals).toEqual([
            expect.objectContaining({ sourceId: NATIVE, agreement: TurnAgreement.Agreed, coverage: 1 }),
        ]);
        expect(turn.signals[0]?.confidenceMean).toBeCloseTo(0.8, 5);
        expect(collated.getCountOf(TurnAgreement.Agreed)).toBe(1);
        expect(collated.referenceSourceId).toBe(REFERENCE);
    });

    it('pairs every substituted word with the reference position it replaces', () => {
        const whisper = [whisperTurnOf('t1', 0, 1200, 'Bonjour le monde')];
        const native = [
            nativeStatementOf('Bonjour les mondes', 0, 1200, [
                nativeWordOf('Bonjour', 0, 400, 0.9),
                nativeWordOf('les', 400, 560, 0.9),
                nativeWordOf('mondes', 560, 1200, 0.9),
            ]),
        ];

        const collated = Container.get(TranscriptCollator).collate(requestOf(whisper, [trackOf(NATIVE, native)]));
        const turn = collated.turns[0] as CollatedTranscript['turns'][number];

        expect(turn.getAgreement()).toBe(TurnAgreement.Divergent);
        expect(divergenceOf(turn)).toEqual([`le>${NATIVE}=les`, `monde>${NATIVE}=mondes`]);
        expect(turn.signals[0]?.coverage).toBeCloseTo(1 / 3, 5);
        expect(collated.getCountOf(TurnAgreement.Divergent)).toBe(1);
    });

    it('keeps confidence unknown on a partial track', () => {
        const whisper = [whisperTurnOf('t1', 0, 1200, 'Bonjour le monde')];
        const native = [
            nativeStatementOf('Bonjour le monde', 0, 1200, [
                nativeWordOf('Bonjour', 0, 400),
                nativeWordOf('le', 400, 560),
                nativeWordOf('monde', 560, 1200),
            ]),
        ];

        const collated = Container.get(TranscriptCollator).collate(requestOf(whisper, [trackOf(NATIVE, native, TrackMode.Partial)]));
        const turn = collated.turns[0] as CollatedTranscript['turns'][number];

        expect(turn.getAgreement()).toBe(TurnAgreement.Agreed);
        expect(turn.words.every((word) => word.confidence === null)).toBe(true);
        expect(turn.words[1]?.startMs).toBe(400);
        expect(turn.signals[0]?.confidenceMean).toBeNull();
        expect(turn.signals[0]?.coverage).toBe(1);
    });

    it('falls back to the reference alone when no track is declared', () => {
        const whisper = [whisperTurnOf('t1', 0, 1200, 'Bonjour le monde')];

        const collated = Container.get(TranscriptCollator).collate(requestOf(whisper, []));
        const turn = collated.turns[0] as CollatedTranscript['turns'][number];

        expect(turn.getAgreement()).toBe(TurnAgreement.ReferenceOnly);
        expect(turn.words.every((word) => word.sourceId === null)).toBe(true);
        expect(turn.words.every((word) => word.startMs === null && word.endMs === null)).toBe(true);
        expect(turn.variantReadings).toHaveLength(0);
        expect(turn.signals).toHaveLength(0);
        expect(collated.getCountOf(TurnAgreement.ReferenceOnly)).toBe(1);
    });

    it('keeps a declared but silent track out of the turn signal', () => {
        const whisper = [whisperTurnOf('t1', 0, 1200, 'Bonjour le monde')];

        const collated = Container.get(TranscriptCollator).collate(requestOf(whisper, [trackOf(SECOND_NATIVE, [], TrackMode.Absent)]));
        const turn = collated.turns[0] as CollatedTranscript['turns'][number];

        expect(turn.getAgreement()).toBe(TurnAgreement.ReferenceOnly);
        expect(turn.signals).toEqual([
            expect.objectContaining({ sourceId: SECOND_NATIVE, agreement: TurnAgreement.ReferenceOnly, coverage: null }),
        ]);
        expect(turn.signals[0]?.confidenceMean).toBeNull();
    });

    it('windows one reference turn over several statements of a track', () => {
        const whisper = [whisperTurnOf('t1', 0, 3000, 'un deux trois quatre')];
        const native = [
            nativeStatementOf('un deux', 0, 1400, [nativeWordOf('un', 0, 600), nativeWordOf('deux', 600, 1400)]),
            nativeStatementOf('trois', 1400, 2100, [nativeWordOf('trois', 1400, 2100)]),
            nativeStatementOf('quatre', 2100, 3000, [nativeWordOf('quatre', 2100, 3000)]),
        ];

        const collated = Container.get(TranscriptCollator).collate(requestOf(whisper, [trackOf(NATIVE, native)]));
        const turn = collated.turns[0] as CollatedTranscript['turns'][number];

        expect(turn.getAgreement()).toBe(TurnAgreement.Agreed);
        expect(turn.words.map((word) => word.startMs)).toEqual([0, 600, 1400, 2100]);
        expect(turn.signals[0]?.coverage).toBe(1);
    });

    it('keeps the first declared track as the bounds priority', () => {
        const whisper = [whisperTurnOf('t1', 0, 1200, 'Bonjour le monde')];
        const native = [
            nativeStatementOf('Bonjour le monde', 0, 1200, [
                nativeWordOf('Bonjour', 0, 400, 0.9),
                nativeWordOf('le', 400, 560, 0.9),
                nativeWordOf('monde', 560, 1200, 0.9),
            ]),
        ];
        const second = [
            nativeStatementOf('Bonjour le mondes', 0, 1200, [
                nativeWordOf('Bonjour', 10, 410),
                nativeWordOf('le', 410, 570),
                nativeWordOf('mondes', 570, 1200),
            ]),
        ];

        const collated = Container.get(TranscriptCollator).collate(
            requestOf(whisper, [trackOf(NATIVE, native), trackOf(SECOND_NATIVE, second, TrackMode.Partial)]),
        );
        const turn = collated.turns[0] as CollatedTranscript['turns'][number];

        expect(turn.getAgreement()).toBe(TurnAgreement.Divergent);
        expect(turn.words.map((word) => word.sourceId)).toEqual([NATIVE, NATIVE, NATIVE]);
        expect(turn.signals.map((signal) => signal.agreement)).toEqual([TurnAgreement.Agreed, TurnAgreement.Divergent]);
        expect(divergenceOf(turn)).toEqual([`monde>${SECOND_NATIVE}=mondes`]);
    });

    it('merges the extra words of several tracks into one bounded token', () => {
        const whisper = [whisperTurnOf('t1', 0, 1000, 'un')];
        const native = [
            nativeStatementOf('un deux', 0, 1000, [nativeWordOf('un', 0, 500), nativeWordOf('deux', 500, 1000)]),
        ];
        const second = [
            nativeStatementOf('un trois', 0, 1000, [nativeWordOf('un', 0, 500), nativeWordOf('trois', 500, 1000)]),
        ];

        const collated = Container.get(TranscriptCollator).collate(
            requestOf(whisper, [trackOf(NATIVE, native), trackOf(SECOND_NATIVE, second, TrackMode.Partial)]),
        );
        const turn = collated.turns[0] as CollatedTranscript['turns'][number];

        expect(divergenceOf(turn)).toEqual([`->${NATIVE}=deux|${SECOND_NATIVE}=trois`]);
        expect(turn.signals[0]?.coverage).toBe(1);
    });

    it('claims a track word only when a turn matched it', () => {
        const whisper = [whisperTurnOf('t1', 0, 1000, 'un deux'), whisperTurnOf('t2', 1000, 2000, 'trois quatre')];
        const native = [
            nativeStatementOf('un deux trois quatre', 0, 2000, [
                nativeWordOf('un', 0, 300),
                nativeWordOf('deux', 300, 900),
                nativeWordOf('trois', 900, 1400),
                nativeWordOf('quatre', 1400, 2000),
            ]),
        ];

        const collated = Container.get(TranscriptCollator).collate(requestOf(whisper, [trackOf(NATIVE, native)]));

        expect(collated.turns[0]?.words.map((word) => word.sourceId)).toEqual([NATIVE, NATIVE]);
        expect(divergenceOf(collated.turns[0] as CollatedTranscript['turns'][number])).toEqual([
            `->${NATIVE}=trois|${NATIVE}=quatre`,
        ]);
        expect(collated.turns[1]?.words.map((word) => word.sourceId)).toEqual([NATIVE, NATIVE]);
        expect(collated.turns[1]?.getAgreement()).toBe(TurnAgreement.Agreed);
    });

    it('sorts unordered turns and statements before fusing', () => {
        const whisper = [whisperTurnOf('late', 2000, 3000, 'trois'), whisperTurnOf('early', 0, 1000, 'un')];
        const native = [
            nativeStatementOf('trois', 2000, 3000, [nativeWordOf('trois', 2000, 3000)]),
            nativeStatementOf('un', 0, 1000, [nativeWordOf('un', 0, 1000)]),
        ];

        const collated = Container.get(TranscriptCollator).collate(requestOf(whisper, [trackOf(NATIVE, native)]));

        expect(collated.turns.map((turn) => turn.id)).toEqual(['early', 'late']);
        expect(collated.turns[0]?.words[0]?.startMs).toBe(0);
        expect(collated.getCountOf(TurnAgreement.Agreed)).toBe(2);
    });

    it('reports an empty reference text as the track alone', () => {
        const whisper = [whisperTurnOf('t1', 0, 1000, '')];
        const native = [nativeStatementOf('un', 0, 1000, [nativeWordOf('un', 0, 1000)])];

        const collated = Container.get(TranscriptCollator).collate(requestOf(whisper, [trackOf(NATIVE, native)]));
        const turn = collated.turns[0] as CollatedTranscript['turns'][number];

        expect(turn.getAgreement()).toBe(TurnAgreement.Divergent);
        expect(turn.words).toHaveLength(0);
        expect(turn.signals[0]?.coverage).toBeNull();
        expect(divergenceOf(turn)).toEqual([`->${NATIVE}=un`]);
    });

    it('collates a real excerpt of the podcast fixture without rewriting the reference text', () => {
        const whisper = [
            whisperTurnOf('t1', 0, 1760, " Bertrand, tu nous fais l'honneur d'être"),
            whisperTurnOf('t2', 1760, 4180, ' parrain de Psychique, cette première saison'),
            whisperTurnOf('t3', 4180, 6240, ' du podcast dédié à la santé mentale.'),
        ];
        const native = [
            nativeStatementOf(
                "L'honneur d'être ta première saison du podcast dédié à la santé mentale. En te remerciant infiniment",
                0,
                4320,
                [
                    nativeWordOf("L'", 0, 0),
                    nativeWordOf('honneur', 0, 1050),
                    nativeWordOf("d'", 1050, 1350),
                    nativeWordOf('être', 1350, 1380),
                    nativeWordOf('ta', 1380, 1620),
                    nativeWordOf('première', 1620, 2340),
                    nativeWordOf('saison', 2340, 2490),
                    nativeWordOf('du', 2490, 2670),
                    nativeWordOf('podcast', 2670, 2880),
                    nativeWordOf('dédié', 2880, 3120),
                    nativeWordOf('à', 3120, 3180),
                    nativeWordOf('la', 3180, 3240),
                    nativeWordOf('santé', 3240, 3330),
                    nativeWordOf('mentale', 3330, 3570),
                    nativeWordOf('.', 3570, 3570),
                    nativeWordOf('En', 3570, 3810),
                    nativeWordOf('te', 3810, 3900),
                    nativeWordOf('remerciant', 3900, 4110),
                    nativeWordOf('infiniment', 4110, 4320),
                ],
            ),
            nativeStatementOf("on se vouvoie, on se tutoie, on se tutoie Bertrand en début d'année", 10560, 13350, [
                nativeWordOf(', on se', 10560, 10560),
                nativeWordOf('vouvoie', 10560, 11430),
                nativeWordOf('on se', 11430, 11610),
                nativeWordOf('tutoie', 11610, 11910),
            ]),
        ];

        const collated = Container.get(TranscriptCollator).collate(requestOf(whisper, [trackOf(NATIVE, native)]));

        expect(collated.turns).toHaveLength(3);
        expect(collated.turns.map((turn) => turn.text)).toEqual(whisper.map((turn) => turn.text));
        expect(collated.getCountOf(TurnAgreement.Agreed)).toBe(0);
        expect(collated.getCountOf(TurnAgreement.Divergent)).toBe(3);
        expect(collated.turns[0]?.signals[0]?.coverage).toBeCloseTo(4 / 8, 5);
        expect(collated.turns[1]?.signals[0]?.coverage).toBeCloseTo(2 / 6, 5);
        expect(collated.turns[2]?.signals[0]?.coverage).toBe(0);
        expect(collated.turns[0]?.words.filter((word) => word.sourceId === NATIVE)).toHaveLength(4);
    });
});
