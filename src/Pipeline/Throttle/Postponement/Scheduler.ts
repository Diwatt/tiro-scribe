import { Container } from '@/Core/Container';
import type { Clock } from '../../Clock';
import { SystemDeviceStateReader } from '../../DeviceState/SystemDeviceStateReader';
import type { DeviceState } from '../../DeviceState/Value/DeviceState';
import { ThermalStatus } from '../../DeviceState/Value/ThermalStatus';
import { SystemClock } from '../../SystemClock';
import type { WaitingPace } from '../Pace/Value/WaitingPace';
import { Postponement } from './Value/Postponement';
import { ResumeCondition } from './Value/ResumeCondition';
import { WaitReason } from './Value/WaitReason';
import { WaitTrigger } from './Value/WaitTrigger';

/**
 * Scheduler - turns a wait into its single postponement: charger on the battery
 * event, cooling racing the thermal event against the learned probe, session
 * end and power saver on the re-check delay, cooldown and resource on delays.
 */
export class Scheduler {
    /** The re-check delay of a wait no event resolves: the session end, the
     * power saver lifting. */
    public static readonly STATE_CHANGE_RETRY_DELAY_MS = 30000;
    public static readonly RESOURCE_RETRY_DELAY_MS = 5000;

    public constructor(
        private readonly deviceStateReader: SystemDeviceStateReader,
        private readonly clock: Clock,
    ) {}

    /** The remaining part of the cooldown deadline the next request pays. */
    public scheduleCooldown(remainingCooldownMs: number): Postponement {
        return Postponement.afterDelay(WaitReason.CooldownPause, null, remainingCooldownMs, this.clock);
    }

    /** The single postponement of a waiting decision, dispatched by its resume
     * condition. */
    public scheduleFor(waitingPace: WaitingPace, deviceState: DeviceState, coolingDelayMs: number): Postponement {
        const reason = waitingPace.reason;
        if (waitingPace.resumeWhen === ResumeCondition.ChargerConnected) {
            return Postponement.onEvent(
                reason,
                ResumeCondition.ChargerConnected,
                this.deviceStateReader.whenCharging(),
            );
        }
        if (waitingPace.resumeWhen === ResumeCondition.DeviceCooled) {
            return this.scheduleCoolingWait(reason, deviceState, coolingDelayMs);
        }

        return Postponement.afterDelay(
            reason,
            waitingPace.resumeWhen,
            Scheduler.STATE_CHANGE_RETRY_DELAY_MS,
            this.clock,
        );
    }

    /** The retry wait of a resource shortage: the demand is re-asked after a
     * fixed delay. */
    public scheduleResourceRetry(reason: WaitReason): Postponement {
        return Postponement.afterDelay(reason, null, Scheduler.RESOURCE_RETRY_DELAY_MS, this.clock);
    }

    /** The cooling wait: the native event wakes it below the status read at this
     * request; on Nominal/Unknown the learned probe alone decides. */
    private scheduleCoolingWait(reason: WaitReason, deviceState: DeviceState, coolingDelayMs: number): Postponement {
        if (
            deviceState.thermalStatus === ThermalStatus.Nominal ||
            deviceState.thermalStatus === ThermalStatus.Unknown
        ) {
            return Postponement.afterDelay(reason, ResumeCondition.DeviceCooled, coolingDelayMs, this.clock);
        }
        const abort = new AbortController();
        const wokenByEvent = this.deviceStateReader
            .whenCooled(deviceState.thermalStatus, abort.signal)
            .then(() => WaitTrigger.Event);
        const probeExpired = this.clock.sleep(coolingDelayMs).then(() => WaitTrigger.Delay);
        const elapsed = Promise.race([wokenByEvent, probeExpired]).then((trigger) => {
            abort.abort();

            return trigger;
        });

        return new Postponement(reason, ResumeCondition.DeviceCooled, coolingDelayMs, elapsed);
    }
}

Container.register(Scheduler, () => new Scheduler(Container.get(SystemDeviceStateReader), Container.get(SystemClock)));
