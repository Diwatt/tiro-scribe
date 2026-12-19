import type { DeviceState } from '../../DeviceState/Value/DeviceState';
import type { RatioChange } from '../../Throttle/Cooldown/Value/RatioChange';
import type { RatioChangeReason } from '../../Throttle/Cooldown/Value/RatioChangeReason';

/** ThrottleAdjustTuningEvent - one AIMD move of the duty ratio with the
 * signals that caused it and the RTF drift context at that moment. */
export class ThrottleAdjustTuningEvent {
    public readonly type = 'throttle_adjust';

    public constructor(
        public readonly fromRatio: number,
        public readonly toRatio: number,
        public readonly reason: RatioChangeReason,
        public readonly thermalStatus: string | null,
        public readonly headroom: number | null,
        public readonly isThermalHeadroomMeasured: boolean,
        public readonly baselineLongRtf: number | null,
        public readonly recentLongRtf: number | null,
        public readonly isCharging: boolean | null,
        public readonly batteryLevel: number | null,
        public readonly availableRamMb: number | null,
    ) {}

    /** The journal line of one AIMD move: the change's cause joined with
     * the post-job reading and the RTF drift context at that moment. */
    public static create(
        change: RatioChange,
        postJobState: DeviceState,
        baselineLongRtf: number | null,
        recentLongRtf: number | null,
    ): ThrottleAdjustTuningEvent {
        return new ThrottleAdjustTuningEvent(
            change.fromRatio,
            change.toRatio,
            change.reason,
            postJobState.thermalStatus,
            postJobState.thermalHeadroom,
            postJobState.isThermalHeadroomMeasured,
            baselineLongRtf,
            recentLongRtf,
            postJobState.isCharging,
            postJobState.batteryLevel,
            postJobState.getAvailableRamMb(),
        );
    }
}
