import { AppLogger } from '@/Core/AppLogger';
import { Container } from '@/Core/Container';
import { ErrorMessage } from '@/Exception';
import type { DeviceState } from '../DeviceState/Value/DeviceState';
import type { FinishedStepJob } from '../Orchestration/Value/FinishedStepJob';
import { AsrSegmentTuningEvent } from '../TuningLog/Value/AsrSegmentTuningEvent';
import { ThermalPaceChangeTuningEvent } from '../TuningLog/Value/ThermalPaceChangeTuningEvent';
import { ThrottleAdjustTuningEvent } from '../TuningLog/Value/ThrottleAdjustTuningEvent';
import type { PassAccumulator } from './Cooldown/PassAccumulator';
import type { Adjustment } from './Cooldown/Value/Adjustment';
import type { Cooldown } from './Cooldown/Value/Cooldown';
import type { GrantedThermalPace } from './Pace/Value/GrantedThermalPace';
import type { Pace } from './Pace/Value/Pace';
import type { PaceDecision } from './Pace/Value/PaceDecision';
import { CoolingRecheck } from './Postponement/Value/CoolingRecheck';
import type { Permission } from './Value/Permission';
import { Verdict } from './Value/Verdict';

/**
 * Telemetry - the throttle's logs and tuning journal: one asked job, the
 * cooling recheck feedback, the thermal pace changes, the finished-job events and
 * the error-path notices. The throttler holds no logger of its own.
 */
export class Telemetry {
    public constructor(private readonly logger: AppLogger) {}

    public logCalibrationSaveFailure(error: unknown): void {
        this.logger.warn('[StepJobThrottler] adaptive profile save failed', { message: ErrorMessage.describe(error) });
    }

    public logCoolingRecheck(previous: CoolingRecheck, next: CoolingRecheck, decision: PaceDecision): void {
        this.logger.debug('[StepJobThrottler] cooling probe', {
            wokenBy: previous.lastTrigger,
            sleptDelayMs: previous.delayMs,
            isStillStrained: CoolingRecheck.isStillStrained(decision),
            nextDelayMs: next.delayMs,
        });
    }

    public logFinished(
        finishedStepJob: FinishedStepJob,
        pace: Pace,
        deviceStateAfter: DeviceState,
        cooldown: Cooldown,
        adjustment: Adjustment,
        passAccumulator: PassAccumulator,
    ): void {
        this.logAsrSegmentEvent(finishedStepJob, deviceStateAfter, cooldown);
        if (adjustment.change !== null) {
            this.logger
                .getChannel(AppLogger.TUNING_CHANNEL)
                .logEvent(
                    ThrottleAdjustTuningEvent.create(
                        adjustment.change,
                        deviceStateAfter,
                        adjustment.learnedCalibration.baseline.rtf,
                        passAccumulator.getRecentLongRtf(),
                    ),
                );
        }
        this.logger.debug('[StepJobThrottler] finished step job closed', {
            step: finishedStepJob.step,
            pace,
            durationMs: finishedStepJob.durationMs,
            succeeded: finishedStepJob.succeeded,
            pauseMs: cooldown.durationMs,
        });
    }

    public logMemoryWait(deviceState: DeviceState): void {
        this.logger.debug('[StepJobThrottler] memory insufficient wait', {
            availableRamMb: deviceState.getAvailableRamMb(),
            isUnderMemoryPressure: deviceState.memory?.isUnderMemoryPressure ?? null,
            isLowRamDevice: deviceState.memory?.isLowRamDevice ?? null,
        });
    }

    public logPermission(
        permission: Permission,
        deviceState: DeviceState,
        decision: PaceDecision,
        remainingCooldownMs: number,
    ): void {
        let loggedPace: Pace | null = null;
        if (decision.verdict === Verdict.Granted) {
            loggedPace = decision.pace;
        }
        this.logger.debug('[StepJobThrottler] step job asked', {
            ...this.getDeviceContext(deviceState),
            decision: permission.verdict,
            reason: permission.reason,
            pace: loggedPace,
            remainingCooldownMs,
        });
    }

    public logPostJobReadFailure(error: unknown): void {
        this.logger.warn('[StepJobThrottler] post-job device state unreadable, the pause falls back to the full one', {
            message: ErrorMessage.describe(error),
        });
    }

    public logThermalPaceChange(
        previousThermalPace: GrantedThermalPace | null,
        grantedThermalPace: GrantedThermalPace,
        deviceState: DeviceState,
    ): void {
        this.logger
            .getChannel(AppLogger.TUNING_CHANNEL)
            .logEvent(
                new ThermalPaceChangeTuningEvent(
                    previousThermalPace?.thermalStatus ?? null,
                    grantedThermalPace.thermalStatus,
                    previousThermalPace?.pace ?? null,
                    grantedThermalPace.pace,
                    deviceState.isCharging,
                    deviceState.getAvailableRamMb(),
                ),
            );
        this.logger.info('[StepJobThrottler] thermal pace changed', {
            fromThermal: previousThermalPace?.thermalStatus ?? null,
            toThermal: grantedThermalPace.thermalStatus,
            fromPace: previousThermalPace?.pace ?? null,
            toPace: grantedThermalPace.pace,
            isCharging: deviceState.isCharging,
            availableRamMb: deviceState.getAvailableRamMb(),
            isThermalHeadroomMeasured: deviceState.isThermalHeadroomMeasured,
        });
    }

    public logStaleCapabilityUnload(capabilities: readonly string[]): void {
        this.logger.warn('[StepJobThrottler] stale native session: model capabilities unloaded for a fresh reload', {
            capabilities,
        });
    }

    public logStaleCapabilityUnloadFailure(capabilities: readonly string[], error: unknown): void {
        this.logger.warn('[StepJobThrottler] stale capability unload failed', {
            capabilities,
            message: ErrorMessage.describe(error),
        });
    }

    private getDeviceContext(deviceState: DeviceState): Record<string, unknown> {
        return {
            availableRamMb: deviceState.getAvailableRamMb(),
            isUnderMemoryPressure: deviceState.memory?.isUnderMemoryPressure ?? null,
            thermalStatus: deviceState.thermalStatus,
            thermalHeadroom: deviceState.thermalHeadroom,
            isThermalHeadroomMeasured: deviceState.isThermalHeadroomMeasured,
            isPowerSaverActive: deviceState.isPowerSaverActive,
            isCharging: deviceState.isCharging,
            batteryLevel: deviceState.batteryLevel,
        };
    }

    private logAsrSegmentEvent(
        finishedStepJob: FinishedStepJob,
        deviceStateAfter: DeviceState,
        cooldown: Cooldown,
    ): void {
        const timing = finishedStepJob.timing;
        if (timing === null) {
            return;
        }
        const event = AsrSegmentTuningEvent.create(timing, deviceStateAfter, cooldown.factor, cooldown.durationMs);
        if (event !== null) {
            this.logger.getChannel(AppLogger.TUNING_CHANNEL).logEvent(event);
        }
    }
}

Container.register(Telemetry, () => new Telemetry(Container.get(AppLogger)));
