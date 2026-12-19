/**
 * SpeechTurnProsodyStopwatch tests: each substage runs its work under the
 * monotonic clock, writes its own field and the built timing sums every stage.
 */

import { SpeechTurnProsodyStopwatch } from '@/Pipeline';

const useClock = (...values: readonly number[]): void => {
    const spy = jest.spyOn(performance, 'now');
    for (const value of values) {
        spy.mockReturnValueOnce(value);
    }
};

describe('SpeechTurnProsodyStopwatch', () => {
    it('times the crepe stage and returns the stage result', async () => {
        useClock(10, 25);
        const stopwatch = new SpeechTurnProsodyStopwatch();

        expect(await stopwatch.timeCrepe(async () => 'pitch')).toBe('pitch');
        expect(stopwatch.buildTiming().crepeMs).toBe(15);
        expect(stopwatch.buildTiming().elapsedMs).toBe(15);
    });

    it('times the syllables stage and returns the stage result', () => {
        useClock(100, 107);
        const stopwatch = new SpeechTurnProsodyStopwatch();

        expect(stopwatch.timeSyllables(() => 'syllables')).toBe('syllables');
        expect(stopwatch.buildTiming().syllablesMs).toBe(7);
    });

    it('times the high-frequency stage and returns the stage result', () => {
        useClock(200, 212);
        const stopwatch = new SpeechTurnProsodyStopwatch();

        expect(stopwatch.timeHighFrequency(() => -15)).toBe(-15);
        expect(stopwatch.buildTiming().highFrequencyMs).toBe(12);
    });

    it('times the periodicity stage and returns the stage result', async () => {
        useClock(1_000, 1_004);
        const stopwatch = new SpeechTurnProsodyStopwatch();

        expect(await stopwatch.timePeriodicity(async () => 9)).toBe(9);
        expect(stopwatch.buildTiming().periodicityMs).toBe(4);
    });

    it('times the other stage and returns the stage result', () => {
        useClock(50, 58);
        const stopwatch = new SpeechTurnProsodyStopwatch();

        expect(stopwatch.timeOther(() => 'prosody')).toBe('prosody');
        expect(stopwatch.buildTiming().otherMs).toBe(8);
    });

    it('builds the timing with every stage and their sum as elapsed', async () => {
        useClock(10, 25, 30, 37, 40, 52, 60, 64, 70, 78);
        const stopwatch = new SpeechTurnProsodyStopwatch();

        await stopwatch.timeCrepe(async () => 'pitch');
        stopwatch.timeSyllables(() => 'syllables');
        stopwatch.timeHighFrequency(() => -15);
        await stopwatch.timePeriodicity(async () => 9);
        stopwatch.timeOther(() => 'prosody');

        const timing = stopwatch.buildTiming();
        expect(timing.crepeMs).toBe(15);
        expect(timing.syllablesMs).toBe(7);
        expect(timing.highFrequencyMs).toBe(12);
        expect(timing.periodicityMs).toBe(4);
        expect(timing.otherMs).toBe(8);
        expect(timing.elapsedMs).toBe(46);
    });
});
