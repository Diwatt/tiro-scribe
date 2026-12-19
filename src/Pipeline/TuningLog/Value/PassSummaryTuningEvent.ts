import type { AdaptiveDutyCycleCalibration } from '@/Entity/AdaptiveDutyCycleCalibration';
import type { ThermalStatus } from '../../DeviceState/Value/ThermalStatus';

/** PassSummaryTuningEvent - one encounter's whole pipeline pass in one line:
 * ASR totals, RTF summary, thermal spread and the learned profile it left. */
export class PassSummaryTuningEvent {
    public readonly type = 'pass_summary';

    public constructor(
        public readonly encounterUuid: string,
        public readonly totalAudioMs: number,
        public readonly totalAsrMs: number,
        public readonly overallRtf: number | null,
        public readonly longSegmentMedianRtf: number | null,
        public readonly nbSegments: number,
        public readonly nbShortInterior: number,
        public readonly nbStepJobsByThermalStatus: Readonly<Record<ThermalStatus, number>>,
        public readonly finalPauseRatio: number,
        public readonly updatedCalibration: AdaptiveDutyCycleCalibration,
    ) {}
}
