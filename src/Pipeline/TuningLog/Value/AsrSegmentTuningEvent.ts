import type { DeviceState } from '../../DeviceState/Value/DeviceState';
import type { StepJobTiming } from '../../Step/Value/StepJobTiming';
import { PostJobDeviceReading } from './PostJobDeviceReading';

/** AsrSegmentTuningEvent - one transcribed ASR segment with the device
 * reading taken right after it: the row every RTF/drift analysis joins on. */
export class AsrSegmentTuningEvent {
    public readonly type = 'asr_segment';
    public readonly encounterUuid: string | null;
    public readonly segmentIndex: number | null;
    public readonly isInterior: boolean;
    public readonly audioDurationMs: number | null;
    public readonly transcribeMs: number | null;
    public readonly rtf: number | null;
    public readonly shortInteriorWarn: boolean;
    public readonly thermalStatus: string | null;
    public readonly headroom: number | null;
    public readonly isThermalHeadroomMeasured: boolean;
    public readonly isCharging: boolean;
    public readonly batteryLevel: number | null;
    public readonly availableRamMb: number | null;
    public readonly effectivePauseRatio: number;
    public readonly pauseMs: number;

    public constructor(
        timing: StepJobTiming,
        deviceReading: PostJobDeviceReading,
        effectivePauseRatio: number,
        pauseMs: number,
    ) {
        this.encounterUuid = timing.encounterUuid;
        this.segmentIndex = timing.place.segmentIndex;
        this.isInterior = timing.place.isInterior;
        this.audioDurationMs = timing.audioDurationMs;
        this.transcribeMs = timing.transcribeMs;
        this.rtf = timing.rtf;
        this.shortInteriorWarn = timing.place.shortInteriorWarn;
        this.thermalStatus = deviceReading.thermalStatus;
        this.headroom = deviceReading.headroom;
        this.isThermalHeadroomMeasured = deviceReading.isThermalHeadroomMeasured;
        this.isCharging = deviceReading.isCharging;
        this.batteryLevel = deviceReading.batteryLevel;
        this.availableRamMb = deviceReading.availableRamMb;
        this.effectivePauseRatio = effectivePauseRatio;
        this.pauseMs = pauseMs;
    }

    /** The journal line of one timed segment job: the timing's measures
     * joined with the post-job reading. Null when the timing carries no
     * segment to journal. */
    public static create(
        timing: StepJobTiming,
        postJobState: DeviceState,
        effectivePauseRatio: number,
        pauseMs: number,
    ): AsrSegmentTuningEvent | null {
        if (timing.audioDurationMs == null) {
            return null;
        }
        if (timing.encounterUuid === null) {
            return null;
        }

        return new AsrSegmentTuningEvent(
            timing,
            PostJobDeviceReading.fromDeviceState(postJobState),
            effectivePauseRatio,
            pauseMs,
        );
    }
}
