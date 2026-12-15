/**
 * ProsodyMeasureAggregator tests: the articulation rate, the pause ratio and
 * the median pause read the qualified gaps (> 200 ms and <= 30 s) over the
 * retained patient acts, the pitch range merges the surviving turns'
 * histograms, and an unmeasurable encounter leaves its measures absent.
 */

import { SpokenPhrase } from '@/Entity/SpokenPhrase';
import { SpeechTurn } from '@/Entity/SpeechTurn';
import { TurnProsodyMetrics } from '@/Entity/TurnProsodyMetrics';
import {
    ArticulationSample,
    ArticulationSelection,
    PauseSpan,
    PitchSelection,
    ProsodyMeasureAggregator,
    ProsodyMeasureInput,
    ProsodyMeasureKind,
    ProsodyMeasurePolicy,
    ProsodyTurn,
    SpeechAct,
} from '@/Pipeline';

const phraseOf = (startMs: number, endMs: number): SpokenPhrase =>
    SpokenPhrase.create('encounter-1', startMs, endMs, 'silero-vad@5');

const speakingActOf = (phrases: readonly SpokenPhrase[]): SpeechAct =>
    new SpeechAct('patient', 0, 40_000, [], true, phrases);

const turnOf = (id: string, startTime: number, endTime: number): SpeechTurn =>
    new SpeechTurn(id, startTime, endTime, 'texte', 'patient', 0.9, 'fr', 1, 0);

const pitchTurnOf = (turnId: string, histogram: readonly number[] | null): ProsodyTurn =>
    new ProsodyTurn(
        turnOf(turnId, 0, 1_000),
        new TurnProsodyMetrics({
            encounterId: 'encounter-1',
            turnId,
            medianPitchHz: 200,
            nbFrames: 10,
            voicedRatio: 1,
            pitchHistogram: histogram as number[] | null,
        }),
    );

const inputOf = (
    overrides: {
        patientTurns?: readonly ProsodyTurn[];
        pitchTurns?: readonly ProsodyTurn[];
        acts?: readonly SpeechAct[];
        pauses?: readonly PauseSpan[];
        spokenMs?: number;
        samples?: readonly ArticulationSample[];
    } = {},
): ProsodyMeasureInput =>
    new ProsodyMeasureInput(
        overrides.patientTurns ?? [],
        [],
        new PitchSelection(overrides.pitchTurns ?? [], []),
        [],
        overrides.acts ?? [],
        overrides.pauses ?? [],
        overrides.spokenMs ?? 0,
        new ArticulationSelection(overrides.samples ?? [], []),
    );

describe('ProsodyMeasureAggregator', () => {
    const aggregator = (): ProsodyMeasureAggregator =>
        new ProsodyMeasureAggregator(ProsodyMeasurePolicy.default());

    it('keeps the long-pause rate absent when the encounter has no spoken time', () => {
        const input = inputOf({
            acts: [speakingActOf([phraseOf(0, 1_000), phraseOf(4_000, 5_000)])],
            pauses: [new PauseSpan(1_000, 4_000)],
            spokenMs: 0,
        });

        const aggregate = aggregator().aggregate(input);

        expect(aggregate.values.get(ProsodyMeasureKind.LongPauses)).toBeUndefined();
    });

    it('keeps the long-pause rate absent without any attached vad phrase', () => {
        const input = inputOf({ acts: [speakingActOf([])], spokenMs: 5_000 });

        const aggregate = aggregator().aggregate(input);

        expect(aggregate.values.get(ProsodyMeasureKind.LongPauses)).toBeUndefined();
        expect(aggregate.values.get(ProsodyMeasureKind.PauseRatio)).toBeUndefined();
        expect(aggregate.values.get(ProsodyMeasureKind.MedianPauseDuration)).toBeUndefined();
        expect(aggregate.values.get(ProsodyMeasureKind.ArticulationRate)).toBeUndefined();
    });

    it('aggregates the articulation rate over total syllables and total phonation', () => {
        const input = inputOf({
            samples: [new ArticulationSample(0, 5, 1_000), new ArticulationSample(2_000, 9, 2_000)],
        });

        const aggregate = aggregator().aggregate(input);

        expect(aggregate.values.get(ProsodyMeasureKind.ArticulationRate)).toBeCloseTo(14 / 3, 6);
    });

    it('qualifies pauses above 200 ms and up to 30 s for the ratio and median', () => {
        const act = speakingActOf([
            phraseOf(0, 1_000),
            phraseOf(1_200, 2_000),
            phraseOf(2_201, 3_000),
            phraseOf(5_500, 6_000),
            phraseOf(36_000, 37_000),
        ]);
        const pauses = [
            new PauseSpan(1_000, 1_200),
            new PauseSpan(2_000, 2_201),
            new PauseSpan(3_000, 5_500),
            new PauseSpan(6_000, 36_000),
        ];
        const input = inputOf({ acts: [act], pauses, spokenMs: 37_000 });

        const aggregate = aggregator().aggregate(input);

        const phonationMs = 1_000 + 800 + 799 + 500 + 1_000;
        expect(aggregate.values.get(ProsodyMeasureKind.PauseRatio)).toBeCloseTo(
            (32_701 / (phonationMs + 32_701)) * 100,
            6,
        );
        expect(aggregate.values.get(ProsodyMeasureKind.MedianPauseDuration)).toBe(2.5);
        expect(aggregate.values.get(ProsodyMeasureKind.LongPauses)).toBeCloseTo(120 / 37, 6);
    });

    it('reconstructs the pitch range from the surviving turns histograms', () => {
        const first = new Array<number>(77).fill(0);
        first[0] = 10;
        const second = new Array<number>(77).fill(0);
        second[40] = 10;
        const input = inputOf({ pitchTurns: [pitchTurnOf('turn-1', first), pitchTurnOf('turn-2', second)] });

        const aggregate = aggregator().aggregate(input);

        expect(aggregate.values.get(ProsodyMeasureKind.PitchRangeSemitones)).toBeCloseTo(20.3, 6);
    });

    it('keeps the pitch range absent without surviving histogram frame', () => {
        const legacy = inputOf({ pitchTurns: [pitchTurnOf('turn-1', null)] });
        const empty = inputOf({ pitchTurns: [] });

        expect(aggregator().aggregate(legacy).values.get(ProsodyMeasureKind.PitchRangeSemitones)).toBeUndefined();
        expect(aggregator().aggregate(empty).values.get(ProsodyMeasureKind.PitchRangeSemitones)).toBeUndefined();
    });
});
