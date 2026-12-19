import { Container } from '@/Core/Container';
import { DeviceState } from '../../DeviceState/Value/DeviceState';
import { ThermalStatus } from '../../DeviceState/Value/ThermalStatus';
import type { PassAccumulator } from './PassAccumulator';
import type { Observation } from './Value/Observation';
import { RatioChangeReason } from './Value/RatioChangeReason';

/**
 * BrakeDetector - reads one finished job's signals and answers why the
 * cooldown must brake now (cooling wait, thermal rise, measured headroom
 * strain, power saver, RTF drift), tracking the last thermal plateau in the
 * pass accumulator so a rise is seen when it happens. Null when no signal brakes.
 */
export class BrakeDetector {
    /** Thermal plateaus from coolest to hottest: index comparison is the rise test. */
    private static readonly THERMAL_STATUS_ORDER: readonly ThermalStatus[] = [
        ThermalStatus.Nominal,
        ThermalStatus.Light,
        ThermalStatus.Moderate,
        ThermalStatus.Severe,
        ThermalStatus.Critical,
        ThermalStatus.Shutdown,
    ];

    public detect(observation: Observation, passAccumulator: PassAccumulator, hasRtfDrifted: boolean): RatioChangeReason | null {
        const thermalStatus = observation.deviceStateAfter.thermalStatus;
        const brakeReason = this.detectBrakeReason(
            observation,
            passAccumulator.getLastThermalStatus(),
            hasRtfDrifted,
        );
        if (BrakeDetector.THERMAL_STATUS_ORDER.includes(thermalStatus)) {
            passAccumulator.setLastThermalStatus(thermalStatus);
        }

        return brakeReason;
    }

    private detectBrakeReason(
        observation: Observation,
        previousThermalStatus: ThermalStatus | null,
        hasRtfDrifted: boolean,
    ): RatioChangeReason | null {
        if (observation.hasWaitedForCooling) {
            return RatioChangeReason.DeviceCooled;
        }
        const state = observation.deviceStateAfter;
        const currentRank = BrakeDetector.THERMAL_STATUS_ORDER.indexOf(state.thermalStatus);
        if (previousThermalStatus !== null && currentRank >= 0) {
            const previousRank = BrakeDetector.THERMAL_STATUS_ORDER.indexOf(previousThermalStatus);
            if (currentRank > previousRank) {
                return RatioChangeReason.ThermalRise;
            }
        }
        if (
            state.isThermalHeadroomMeasured &&
            (state.thermalHeadroom ?? 0) > DeviceState.HEADROOM_DOWNGRADE_THRESHOLD
        ) {
            return RatioChangeReason.HeadroomStrain;
        }
        if (state.isPowerSaverActive) {
            return RatioChangeReason.PowerSaver;
        }
        if (hasRtfDrifted) {
            return RatioChangeReason.RtfDrift;
        }

        return null;
    }
}

Container.register(BrakeDetector, () => new BrakeDetector());
