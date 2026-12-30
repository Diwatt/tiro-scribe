import { WaitReason } from '@/Pipeline';
import { WaitReasonCategory } from './Value/WaitReasonCategory';

/** WaitReasonCategoryReader - the one reading of why the pipeline pass holds:
 * the battery reasons only hold while the phone is unplugged, the thermal ones
 * always do, the failed-pass backoff is announced as a retry. */
export class WaitReasonCategoryReader {
    public static readonly CHARGER_REASONS: readonly WaitReason[] = [
        WaitReason.BatteryLow,
        WaitReason.BatteryReservedForRecording,
        WaitReason.ChargingRequired,
    ];
    public static readonly COOLING_REASONS: readonly WaitReason[] = [
        WaitReason.ThermalHeadroomLow,
        WaitReason.ThermalLightOrWorse,
        WaitReason.ThermalModerateOrWorse,
        WaitReason.ThermalSevereOrWorse,
    ];

    public static getCategory(reason: WaitReason | null, isCharging: boolean): WaitReasonCategory {
        if (reason === null) {
            return WaitReasonCategory.None;
        }
        if (reason === WaitReason.ProcessingFailed) {
            return WaitReasonCategory.Retrying;
        }
        if (WaitReasonCategoryReader.COOLING_REASONS.includes(reason)) {
            return WaitReasonCategory.CoolingDown;
        }
        if (WaitReasonCategoryReader.CHARGER_REASONS.includes(reason) && !isCharging) {
            return WaitReasonCategory.WaitingForCharge;
        }

        return WaitReasonCategory.Other;
    }
}
