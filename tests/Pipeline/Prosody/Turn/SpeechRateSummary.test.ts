/**
 * SpeechRateSummary tests: the articulation rate is the turn word count over
 * the turn duration. A turn without words or without duration has no rate at
 * all: zero per minute, never a NaN.
 */

import { SpeechRateSummary } from '@/Pipeline';

describe('SpeechRateSummary', () => {
    it('converts the words of the turn to words per minute', () => {
        const summary = SpeechRateSummary.of(10, 5_000);

        expect(summary.nbWords).toBe(10);
        expect(summary.wordsPerMinute).toBe(120);
    });

    it('reports no rate for a turn without words', () => {
        const summary = SpeechRateSummary.of(0, 5_000);

        expect(summary.nbWords).toBe(0);
        expect(summary.wordsPerMinute).toBe(0);
    });

    it('reports no rate for a zero-duration turn', () => {
        const summary = SpeechRateSummary.of(4, 0);

        expect(summary.nbWords).toBe(4);
        expect(summary.wordsPerMinute).toBe(0);
    });

    it('reports no rate for a negative duration', () => {
        expect(SpeechRateSummary.of(4, -500).wordsPerMinute).toBe(0);
    });
});
