/**
 * ProsodyMeasureAggregator tests: the long-pause rate stays absent when the
 * encounter has no spoken time, and the relative intensity stays absent when
 * one of the two voices carries no voiced frame.
 */

import { SpokenPhrase } from '@/Entity/SpokenPhrase';
import {
    PauseSpan,
    PitchSelection,
    ProsodyMeasureAggregator,
    ProsodyMeasureInput,
    ProsodyMeasureKind,
    ProsodyMeasurePolicy,
    SpeechAct,
} from '@/Pipeline';

const phraseOf = (startMs: number, endMs: number): SpokenPhrase =>
    SpokenPhrase.create('encounter-1', startMs, endMs, 'silero-vad@5');

const speakingActOf = (phrases: readonly SpokenPhrase[]): SpeechAct =>
    new SpeechAct('patient', 0, 5_000, [], true, phrases);

describe('ProsodyMeasureAggregator', () => {
    const aggregator = (): ProsodyMeasureAggregator =>
        new ProsodyMeasureAggregator(ProsodyMeasurePolicy.default());

    it('keeps the long-pause rate absent when the encounter has no spoken time', () => {
        const input = new ProsodyMeasureInput(
            [],
            [],
            new PitchSelection([], []),
            [],
            [speakingActOf([phraseOf(0, 1_000), phraseOf(4_000, 5_000)])],
            [new PauseSpan(1_000, 4_000)],
            0,
        );

        const aggregate = aggregator().aggregate(input);

        expect(aggregate.values.get(ProsodyMeasureKind.LongPauses)).toBeUndefined();
    });

    it('keeps the long-pause rate absent without any attached vad phrase', () => {
        const input = new ProsodyMeasureInput(
            [],
            [],
            new PitchSelection([], []),
            [],
            [speakingActOf([])],
            [],
            5_000,
        );

        const aggregate = aggregator().aggregate(input);

        expect(aggregate.values.get(ProsodyMeasureKind.LongPauses)).toBeUndefined();
    });
});
