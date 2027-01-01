/**
 * ProsodyMeasureAggregator tests: the articulation rate, the pause ratio and
 * the median pause read the qualified gaps (> 200 ms and <= 30 s) over the
 * voice activity trace, the pitch range merges the surviving turns'
 * histograms, and an unmeasurable encounter leaves its measures absent.
 */

import { SpeechTurn } from '@/Entity/SpeechTurn';
import { AsrOrigin } from '@/Entity/Value/AsrOrigin';
import { SpeakerAttribution } from '@/Entity/Value/SpeakerAttribution';
import { TurnProsodyRecord } from '@/Entity/TurnProsodyRecord';
import {
    ArticulationSample,
    ArticulationSelection,
    PauseInterval,
    PauseReading,
    PitchSelection,
    ProsodyMeasureAggregator,
    ProsodyMeasureInput,
    ProsodyMeasureKind,
    ProsodyMeasurePolicy,
    ProsodyTurn,
    ResponseDelaySummary,
    MergedTurn,
    SampleSelection,
    SpeakerTurnMatch,
    VoiceActivityTrace,
    VoicedInterval,
} from '@/Pipeline';

const traceOf = (...intervals: readonly [number, number][]): VoiceActivityTrace =>
    new VoiceActivityTrace(intervals.map(([startMs, endMs]) => new VoicedInterval(startMs, endMs)));

const speakingTurnOf = (): MergedTurn => new MergedTurn('patient', 0, 40_000, [], true);

const turnOf = (id: string, startTime: number, endTime: number): SpeechTurn =>
    new SpeechTurn(id, startTime, endTime, 'texte', 0.9, new SpeakerAttribution('patient', 1), new AsrOrigin('fr', 0));

const pitchTurnOf = (turnId: string, histogram: readonly number[] | null): ProsodyTurn =>
    new ProsodyTurn(
        turnOf(turnId, 0, 1_000),
        new TurnProsodyRecord({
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
        mergedTurns?: readonly MergedTurn[];
        pauses?: readonly PauseInterval[];
        spokenMs?: number;
        samples?: readonly ArticulationSample[];
        trace?: VoiceActivityTrace;
        responseDelay?: ResponseDelaySummary | null;
    } = {},
): ProsodyMeasureInput =>
    new ProsodyMeasureInput(
        new SpeakerTurnMatch(overrides.patientTurns ?? [], []),
        new SampleSelection(
            new PitchSelection(overrides.pitchTurns ?? [], []),
            new ArticulationSelection(overrides.samples ?? [], []),
        ),
        [],
        overrides.mergedTurns ?? [],
        new PauseReading(overrides.pauses ?? [], overrides.spokenMs ?? 0),
        overrides.trace ?? traceOf(),
        overrides.responseDelay ?? null,
    );

describe('ProsodyMeasureAggregator', () => {
    const aggregator = (): ProsodyMeasureAggregator =>
        new ProsodyMeasureAggregator(ProsodyMeasurePolicy.default());

    it('keeps the long-pause rate absent when the encounter has no spoken time', () => {
        const input = inputOf({
            mergedTurns: [speakingTurnOf()],
            pauses: [new PauseInterval(1_000, 4_000)],
            spokenMs: 0,
            trace: traceOf([0, 1_000], [4_000, 5_000]),
        });

        const aggregate = aggregator().aggregate(input);

        expect(aggregate.values.get(ProsodyMeasureKind.LongPauses)).toBeUndefined();
    });

    it('keeps the trace dependent measures absent on an empty voice activity trace', () => {
        const input = inputOf({ mergedTurns: [speakingTurnOf()], spokenMs: 5_000, trace: traceOf() });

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
        const mergedTurn = speakingTurnOf();
        const pauses = [
            new PauseInterval(1_000, 1_200),
            new PauseInterval(2_000, 2_201),
            new PauseInterval(3_000, 5_500),
            new PauseInterval(6_000, 36_000),
        ];
        const trace = traceOf([0, 1_000], [1_200, 2_000], [2_201, 3_000], [5_500, 6_000], [36_000, 37_000]);
        const input = inputOf({ mergedTurns: [mergedTurn], pauses, spokenMs: 37_000, trace });

        const aggregate = aggregator().aggregate(input);

        const phonationMs = 1_000 + 800 + 799 + 500 + 1_000;
        expect(aggregate.values.get(ProsodyMeasureKind.PauseRatio)).toBeCloseTo(
            (32_701 / (phonationMs + 32_701)) * 100,
            6,
        );
        expect(aggregate.values.get(ProsodyMeasureKind.MedianPauseDuration)).toBe(2.5);
        expect(aggregate.values.get(ProsodyMeasureKind.LongPauses)).toBeCloseTo(120 / 37, 6);
    });

    it('exposes the counted long pauses with their place, the short and out-of-bounds silences left out', () => {
        const pauses = [
            new PauseInterval(1_000, 1_200),
            new PauseInterval(3_000, 5_500),
            new PauseInterval(8_000, 38_000),
            new PauseInterval(40_000, 90_000),
        ];
        const trace = traceOf([0, 1_000], [1_200, 3_000], [5_500, 8_000], [38_000, 40_000], [90_000, 91_000]);
        const input = inputOf({ mergedTurns: [speakingTurnOf()], pauses, spokenMs: 91_000, trace });

        const aggregate = aggregator().aggregate(input);

        expect(aggregate.longPauses.map((pause) => [pause.startMs, pause.endMs])).toEqual([
            [3_000, 5_500],
            [8_000, 38_000],
        ]);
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

const measuredTurnOf = (
    turnId: string,
    overrides: {
        nbFrames?: number;
        intensityDispersionDb?: number;
        highFrequencyEnergyRatioDb?: number | null;
        voicePeriodicityDb?: number | null;
    } = {},
): ProsodyTurn =>
    new ProsodyTurn(
        turnOf(turnId, 0, 10_000),
        new TurnProsodyRecord({
            encounterId: 'encounter-1',
            turnId,
            medianPitchHz: 200,
            nbFrames: overrides.nbFrames ?? 10,
            voicedRatio: 1,
            intensityDispersionDb: overrides.intensityDispersionDb ?? 0,
            highFrequencyEnergyRatioDb: overrides.highFrequencyEnergyRatioDb ?? null,
            voicePeriodicityDb: overrides.voicePeriodicityDb ?? null,
        }),
    );

    it('exposes the prepared response delay summary in seconds', () => {
        const responseDelay = new ResponseDelaySummary(300, 420, 3);

        const aggregate = aggregator().aggregate(inputOf({ responseDelay }));

        expect(aggregate.values.get(ProsodyMeasureKind.ResponseDelay)).toBeCloseTo(0.3, 6);
        expect(aggregate.responseDelay).toBe(responseDelay);
    });

    it('reads the median pitch from the merged histogram, not the median of turn medians', () => {
        const high = new Array<number>(77).fill(0);
        high[72] = 2;
        const low = new Array<number>(77).fill(0);
        low[38] = 100;
        const input = inputOf({ pitchTurns: [pitchTurnOf('turn-1', high), pitchTurnOf('turn-2', low)] });

        const medianPitchHz = aggregator().aggregate(input).values.get(ProsodyMeasureKind.MedianPitch);

        expect(medianPitchHz).toBeGreaterThan(145);
        expect(medianPitchHz).toBeLessThan(160);
    });

    it('weights the intensity variability by the voiced frames of each turn', () => {
        const input = inputOf({
            patientTurns: [
                measuredTurnOf('turn-1', { nbFrames: 1_000, intensityDispersionDb: 0 }),
                measuredTurnOf('turn-2', { nbFrames: 10, intensityDispersionDb: 10 }),
            ],
        });

        expect(aggregator().aggregate(input).values.get(ProsodyMeasureKind.IntensityVariability)).toBeLessThan(0.5);
    });

    it('aggregates the alpha ratio weighted by the voiced frames', () => {
        const input = inputOf({
            patientTurns: [
                measuredTurnOf('turn-1', { nbFrames: 1_000, highFrequencyEnergyRatioDb: -20 }),
                measuredTurnOf('turn-2', { nbFrames: 10, highFrequencyEnergyRatioDb: 0 }),
            ],
        });

        expect(aggregator().aggregate(input).values.get(ProsodyMeasureKind.HighFrequencyEnergyRatio)).toBeLessThan(-19);
    });

    it('aggregates the voice periodicity as a median weighted by voiced frames', () => {
        const input = inputOf({
            patientTurns: [
                measuredTurnOf('turn-1', { nbFrames: 1_000, voicePeriodicityDb: 5 }),
                measuredTurnOf('turn-2', { nbFrames: 10, voicePeriodicityDb: 20 }),
            ],
        });

        expect(aggregator().aggregate(input).values.get(ProsodyMeasureKind.VoicePeriodicity)).toBe(5);
        expect(aggregator().aggregate(inputOf({})).values.get(ProsodyMeasureKind.VoicePeriodicity)).toBeUndefined();
    });
});
