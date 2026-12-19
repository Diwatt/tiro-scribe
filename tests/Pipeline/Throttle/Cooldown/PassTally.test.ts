import { ThermalStatus } from '@/Pipeline/DeviceState/Value/ThermalStatus';
import { PassTally } from '@/Pipeline/Throttle/Cooldown/PassTally';

describe('PassTally', () => {
    it('counts jobs per power source', () => {
        const tally = new PassTally();

        expect(tally.hasObservedJobs(true)).toBe(false);
        expect(tally.hasObservedJobs(false)).toBe(false);

        tally.countJob(true);
        expect(tally.hasObservedJobs(true)).toBe(true);
        expect(tally.hasObservedJobs(false)).toBe(false);

        tally.countJob(false);
        expect(tally.hasObservedJobs(false)).toBe(true);
    });

    it('counts thermal statuses and answers a copy of the spread', () => {
        const tally = new PassTally();
        tally.countThermalStatus(ThermalStatus.Nominal);
        tally.countThermalStatus(ThermalStatus.Nominal);
        tally.countThermalStatus(ThermalStatus.Unknown);

        const spread = tally.getNbJobsByThermalStatus();
        expect(spread[ThermalStatus.Nominal]).toBe(2);
        expect(spread[ThermalStatus.Unknown]).toBe(1);
        expect(spread[ThermalStatus.Severe]).toBe(0);

        (spread as Record<ThermalStatus, number>)[ThermalStatus.Nominal] = 99;
        expect(tally.getNbJobsByThermalStatus()[ThermalStatus.Nominal]).toBe(2);
    });

    it('keeps the last three long-segment RTFs and counts every long segment seen', () => {
        const tally = new PassTally();
        expect(tally.getRecentLongRtf()).toBeNull();
        expect(tally.getNbLongSegmentsSeen()).toBe(0);

        tally.addLongSegmentRtf(1);
        tally.addLongSegmentRtf(2);
        tally.addLongSegmentRtf(3);

        expect(tally.getRecentLongRtfs()).toEqual([1, 2, 3]);
        expect(tally.getRecentLongRtf()).toBe(2);
        expect(tally.getNbLongSegmentsSeen()).toBe(3);

        tally.addLongSegmentRtf(4);
        expect(tally.getRecentLongRtfs()).toEqual([2, 3, 4]);
        expect(tally.getRecentLongRtf()).toBe(3);
        expect(tally.getNbLongSegmentsSeen()).toBe(4);
    });

    it('counts stable jobs and answers the streak', () => {
        const tally = new PassTally();

        expect(tally.countStableJob()).toBe(1);
        expect(tally.countStableJob()).toBe(2);

        tally.restartStableCount();
        expect(tally.countStableJob()).toBe(1);
    });

    it('arms a hold-off, restarts the stable count and consumes the hold-off jobs', () => {
        const tally = new PassTally();
        tally.countStableJob();
        expect(tally.hasHoldOff()).toBe(false);

        tally.startHoldOff(2);
        expect(tally.hasHoldOff()).toBe(true);
        expect(tally.countStableJob()).toBe(1);

        // consuming a hold-off job restarts the stable count too
        tally.consumeHoldOffJob();
        expect(tally.hasHoldOff()).toBe(true);
        expect(tally.countStableJob()).toBe(1);
        tally.consumeHoldOffJob();
        expect(tally.hasHoldOff()).toBe(false);
    });

    it('remembers the last ordered thermal status', () => {
        const tally = new PassTally();
        expect(tally.getLastThermalStatus()).toBeNull();

        tally.setLastThermalStatus(ThermalStatus.Light);
        expect(tally.getLastThermalStatus()).toBe(ThermalStatus.Light);
    });
});
