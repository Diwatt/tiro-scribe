import { ThermalStatus } from '@/Pipeline/DeviceState/Value/ThermalStatus';
import { RtfBaseline } from '@/Pipeline/Throttle/Cooldown/Value/RtfBaseline';

describe('RtfBaseline', () => {
    it('starts empty and unfrozen', () => {
        const baseline = RtfBaseline.empty();

        expect(baseline.rtf).toBeNull();
        expect(baseline.coldRtfs).toEqual([]);
        expect(baseline.isFrozen).toBe(false);
    });

    it('freezes at the sixth cold nominal sample and keeps the median', () => {
        let baseline = RtfBaseline.empty();
        for (const rtf of [1, 0.8, 1.2, 1, 1, 1]) {
            baseline = baseline.withLongSegment(rtf, ThermalStatus.Nominal);
        }

        expect(baseline.isFrozen).toBe(true);
        expect(baseline.coldRtfs).toHaveLength(RtfBaseline.BASELINE_COLD_SAMPLES);
        expect(baseline.rtf).toBe(1);
    });

    it('leaves the baseline untouched on a warm reading while unfrozen', () => {
        const baseline = RtfBaseline.empty();

        expect(baseline.withLongSegment(1, ThermalStatus.Light)).toBe(baseline);
    });

    it('ignores further samples once frozen', () => {
        const frozen = RtfBaseline.frozenAt(0.9);

        expect(frozen.withLongSegment(2, ThermalStatus.Nominal)).toBe(frozen);
    });

    it('seeds from a persisted baseline already frozen, or empty when null', () => {
        expect(RtfBaseline.frozenAt(0.9).isFrozen).toBe(true);
        expect(RtfBaseline.frozenAt(0.9).rtf).toBe(0.9);
        expect(RtfBaseline.frozenAt(null).isFrozen).toBe(false);
        expect(RtfBaseline.frozenAt(null).rtf).toBeNull();
    });

    it('never drifts without a frozen reference', () => {
        expect(RtfBaseline.empty().hasDrifted([2, 2, 2], 10)).toBe(false);
        expect(RtfBaseline.frozenAt(null).hasDrifted([2, 2, 2], 10)).toBe(false);
    });

    it('never drifts under the minimum number of long segments', () => {
        const baseline = RtfBaseline.frozenAt(1);

        expect(baseline.hasDrifted([2, 2, 2], RtfBaseline.MIN_LONG_SEGMENTS_FOR_DRIFT - 1)).toBe(false);
    });

    it('never drifts on an empty recent window', () => {
        expect(RtfBaseline.frozenAt(1).hasDrifted([], 10)).toBe(false);
    });

    it('drifts once the recent median passes the frozen reference by the factor', () => {
        const baseline = RtfBaseline.frozenAt(1);

        expect(baseline.hasDrifted([1.2, 1.2, 1.2], 6)).toBe(false);
        expect(baseline.hasDrifted([1, 1.3, 1.3], 6)).toBe(true);
    });
});
