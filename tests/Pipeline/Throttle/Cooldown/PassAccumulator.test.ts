import { ThermalStatus } from '@/Pipeline/DeviceState/Value/ThermalStatus';
import { PassAccumulator } from '@/Pipeline/Throttle/Cooldown/PassAccumulator';

describe('PassAccumulator', () => {
    it('counts jobs per power source', () => {
        const accumulator = new PassAccumulator();

        expect(accumulator.hasObservedJobs(true)).toBe(false);
        expect(accumulator.hasObservedJobs(false)).toBe(false);

        accumulator.countJob(true);
        expect(accumulator.hasObservedJobs(true)).toBe(true);
        expect(accumulator.hasObservedJobs(false)).toBe(false);

        accumulator.countJob(false);
        expect(accumulator.hasObservedJobs(false)).toBe(true);
    });

    it('counts thermal statuses and answers a copy of the spread', () => {
        const accumulator = new PassAccumulator();
        accumulator.countThermalStatus(ThermalStatus.Nominal);
        accumulator.countThermalStatus(ThermalStatus.Nominal);
        accumulator.countThermalStatus(ThermalStatus.Unknown);

        const spread = accumulator.getNbJobsByThermalStatus();
        expect(spread[ThermalStatus.Nominal]).toBe(2);
        expect(spread[ThermalStatus.Unknown]).toBe(1);
        expect(spread[ThermalStatus.Severe]).toBe(0);

        (spread as Record<ThermalStatus, number>)[ThermalStatus.Nominal] = 99;
        expect(accumulator.getNbJobsByThermalStatus()[ThermalStatus.Nominal]).toBe(2);
    });

    it('keeps the last three long-segment RTFs and counts every long segment seen', () => {
        const accumulator = new PassAccumulator();
        expect(accumulator.getRecentLongRtf()).toBeNull();
        expect(accumulator.getNbLongSegmentsSeen()).toBe(0);

        accumulator.addLongSegmentRtf(1);
        accumulator.addLongSegmentRtf(2);
        accumulator.addLongSegmentRtf(3);

        expect(accumulator.getRecentLongRtfs()).toEqual([1, 2, 3]);
        expect(accumulator.getRecentLongRtf()).toBe(2);
        expect(accumulator.getNbLongSegmentsSeen()).toBe(3);

        accumulator.addLongSegmentRtf(4);
        expect(accumulator.getRecentLongRtfs()).toEqual([2, 3, 4]);
        expect(accumulator.getRecentLongRtf()).toBe(3);
        expect(accumulator.getNbLongSegmentsSeen()).toBe(4);
    });

    it('counts long segments since the last RTF-drift brake and consumes the drift window', () => {
        const accumulator = new PassAccumulator();
        accumulator.addLongSegmentRtf(1);
        accumulator.addLongSegmentRtf(2);

        expect(accumulator.getNbLongSegmentsSinceRtfBrake()).toBe(2);
        accumulator.consumeRtfDriftWindow();

        expect(accumulator.getNbLongSegmentsSinceRtfBrake()).toBe(0);
        expect(accumulator.getRecentLongRtfs()).toEqual([]);
        expect(accumulator.getRecentLongRtf()).toBeNull();
        expect(accumulator.getNbLongSegmentsSeen()).toBe(2);
    });

    it('counts stable jobs and answers the streak', () => {
        const accumulator = new PassAccumulator();

        expect(accumulator.countStableJob()).toBe(1);
        expect(accumulator.countStableJob()).toBe(2);

        accumulator.restartStableCount();
        expect(accumulator.countStableJob()).toBe(1);
    });

    it('arms a hold-off, restarts the stable count and consumes the hold-off jobs', () => {
        const accumulator = new PassAccumulator();
        accumulator.countStableJob();
        expect(accumulator.hasHoldOff()).toBe(false);

        accumulator.startHoldOff(2);
        expect(accumulator.hasHoldOff()).toBe(true);
        expect(accumulator.countStableJob()).toBe(1);

        // consuming a hold-off job restarts the stable count too
        accumulator.consumeHoldOffJob();
        expect(accumulator.hasHoldOff()).toBe(true);
        expect(accumulator.countStableJob()).toBe(1);
        accumulator.consumeHoldOffJob();
        expect(accumulator.hasHoldOff()).toBe(false);
    });

    it('remembers the last ordered thermal status', () => {
        const accumulator = new PassAccumulator();
        expect(accumulator.getLastThermalStatus()).toBeNull();

        accumulator.setLastThermalStatus(ThermalStatus.Light);
        expect(accumulator.getLastThermalStatus()).toBe(ThermalStatus.Light);
    });
});
