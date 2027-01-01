import type { AdaptiveDutyCycleCalibration } from '@/Entity/AdaptiveDutyCycleCalibration';
import type { ThermalStatus } from '../../DeviceState/Value/ThermalStatus';
import type { PassAsrSummary } from './PassAsrSummary';

/** PassSummaryTuningEvent - one encounter's whole pipeline pass in one line:
 * ASR totals, RTF summary, thermal spread and the learned profile it left. */
export class PassSummaryTuningEvent {
    public readonly type = 'pass_summary';
    public readonly encounterUuid: string;
    public readonly totalAudioMs: number;
    public readonly totalAsrMs: number;
    public readonly overallRtf: number | null;
    public readonly longSegmentMedianRtf: number | null;
    public readonly nbSegments: number;
    public readonly nbShortInterior: number;
    public readonly nbStepJobsByThermalStatus: Readonly<Record<ThermalStatus, number>>;
    public readonly finalPauseRatio: number;
    public readonly updatedCalibration: AdaptiveDutyCycleCalibration;

    public constructor(
        encounterUuid: string,
        asrSummary: PassAsrSummary,
        nbStepJobsByThermalStatus: Readonly<Record<ThermalStatus, number>>,
        finalPauseRatio: number,
        updatedCalibration: AdaptiveDutyCycleCalibration,
    ) {
        this.encounterUuid = encounterUuid;
        this.totalAudioMs = asrSummary.totalAudioMs;
        this.totalAsrMs = asrSummary.totalAsrMs;
        this.overallRtf = asrSummary.overallRtf;
        this.longSegmentMedianRtf = asrSummary.longSegmentMedianRtf;
        this.nbSegments = asrSummary.nbSegments;
        this.nbShortInterior = asrSummary.nbShortInterior;
        this.nbStepJobsByThermalStatus = nbStepJobsByThermalStatus;
        this.finalPauseRatio = finalPauseRatio;
        this.updatedCalibration = updatedCalibration;
    }
}
