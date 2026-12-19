import { Statistics } from '@/Math';
import { ThermalStatus } from '../../../DeviceState/Value/ThermalStatus';

/**
 * RtfBaseline - the cold long-segment RTF reference and the drift test: the
 * median of the first cold long samples, then frozen; short segments never
 * enter. The drift compares the recent window's median against the frozen
 * reference once enough long segments passed.
 */
export class RtfBaseline {
    public static readonly LONG_SEGMENT_MIN_MS = 15_000;
    public static readonly BASELINE_COLD_SAMPLES = 6;
    public static readonly MIN_LONG_SEGMENTS_FOR_DRIFT = 6;
    public static readonly RTF_DRIFT_FACTOR = 1.25;

    private constructor(
        public readonly rtf: number | null,
        public readonly coldRtfs: readonly number[],
        public readonly isFrozen: boolean,
    ) {}

    public static empty(): RtfBaseline {
        return new RtfBaseline(null, [], false);
    }

    /** The baseline seeded from a persisted profile (frozen when non-null). */
    public static frozenAt(rtf: number | null): RtfBaseline {
        return new RtfBaseline(rtf, [], rtf !== null);
    }

    /** Whether the recent long-segment RTFs drifted past the frozen baseline (+25 %). */
    public hasDrifted(recentRtfs: readonly number[], nbLongSegmentsSeen: number): boolean {
        if (
            this.rtf === null ||
            !this.isFrozen ||
            nbLongSegmentsSeen < RtfBaseline.MIN_LONG_SEGMENTS_FOR_DRIFT ||
            recentRtfs.length === 0
        ) {
            return false;
        }
        const recentMedianRtf = Statistics.getMedianOf(recentRtfs);

        return recentMedianRtf > this.rtf * RtfBaseline.RTF_DRIFT_FACTOR;
    }

    /** Adds one cold long-segment RTF: while the baseline is unfrozen, a
     * Nominal reading feeds the cold samples and the median; six samples
     * freeze it. Any other reading leaves the baseline untouched. */
    public withLongSegment(rtf: number, thermalStatus: ThermalStatus): RtfBaseline {
        if (this.isFrozen || thermalStatus !== ThermalStatus.Nominal) {
            return this;
        }
        const coldRtfs = [...this.coldRtfs, rtf];

        return new RtfBaseline(
            Statistics.getMedianOf(coldRtfs),
            coldRtfs,
            coldRtfs.length >= RtfBaseline.BASELINE_COLD_SAMPLES,
        );
    }
}
