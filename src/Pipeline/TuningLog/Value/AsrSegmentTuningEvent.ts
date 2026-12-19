import type { DeviceState } from '../../DeviceState/Value/DeviceState';
import type { StepJobTiming } from '../../Step/Value/StepJobTiming';

/** AsrSegmentTuningEvent - one transcribed ASR segment with the device
 * reading taken right after it: the row every RTF/drift analysis joins on. */
export class AsrSegmentTuningEvent {
    public readonly type = 'asr_segment';

    public constructor(
        public readonly encounterUuid: string,
        public readonly segmentIndex: number | null,
        public readonly isInterior: boolean,
        public readonly audioDurationMs: number | null,
        public readonly transcribeMs: number | null,
        public readonly rtf: number | null,
        public readonly shortInteriorWarn: boolean,
        public readonly thermalStatus: string | null,
        public readonly headroom: number | null,
        public readonly isThermalHeadroomMeasured: boolean | null,
        public readonly isCharging: boolean | null,
        public readonly batteryLevel: number | null,
        public readonly availableRamMb: number | null,
        public readonly effectivePauseRatio: number,
        public readonly pauseMs: number,
    ) {}

    /** The journal line of one timed segment job: the timing's measures
     * joined with the post-job reading (every signal null when it could not
     * be read). Null when the timing carries no segment to journal. */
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
            timing.encounterUuid,
            timing.segmentIndex,
            timing.isInterior,
            timing.audioDurationMs,
            timing.transcribeMs,
            timing.rtf,
            timing.shortInteriorWarn,
            postJobState.thermalStatus,
            postJobState.thermalHeadroom,
            postJobState.isThermalHeadroomMeasured,
            postJobState.isCharging,
            postJobState.batteryLevel,
            postJobState.getAvailableRamMb(),
            effectivePauseRatio,
            pauseMs,
        );
    }
}
