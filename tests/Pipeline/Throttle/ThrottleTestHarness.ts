import type { AppLogger } from '@/Core/AppLogger';
import { BrakeDetector } from '@/Pipeline/Throttle/Cooldown/BrakeDetector';
import { Calculator } from '@/Pipeline/Throttle/Cooldown/Calculator';
import { RatioAdjuster } from '@/Pipeline/Throttle/Cooldown/RatioAdjuster';
import { PassAccumulator } from '@/Pipeline/Throttle/Cooldown/PassAccumulator';
import { StepJobThrottler } from '@/Pipeline/Throttle/StepJobThrottler';
import { Telemetry } from '@/Pipeline/Throttle/Telemetry';
import { CooldownLearning } from '@/Pipeline/Throttle/Value/CooldownLearning';
import { JobAdmission } from '@/Pipeline/Throttle/Value/JobAdmission';
import type { Policy } from '@/Pipeline/Throttle/Pace/Policy';
import { Scheduler } from '@/Pipeline/Throttle/Postponement/Scheduler';
import type { Reserver } from '@/Pipeline/Throttle/Resource/Reserver';
import { PipelineActivity } from '@/Pipeline/Orchestration/PipelineActivity';
import { DeviceMemory } from '@/Pipeline/DeviceState/Value/DeviceMemory';
import { PowerReading } from '@/Pipeline/DeviceState/Value/PowerReading';
import { ThermalReading } from '@/Pipeline/DeviceState/Value/ThermalReading';
import { DeviceState } from '@/Pipeline/DeviceState/Value/DeviceState';
import { SystemDeviceStateReader } from '@/Pipeline/DeviceState/SystemDeviceStateReader';
import type { Clock } from '@/Pipeline/Clock';
import { ThermalStatus } from '@/Pipeline/DeviceState/Value/ThermalStatus';
import { ThermalStatusMapper } from '@/Pipeline/DeviceState/ThermalStatusMapper';
import type { AdaptiveDutyCycleCalibrationRepository } from '@/Repository/AdaptiveDutyCycleCalibrationRepository';
import type { StepDurationCalibrationRepository } from '@/Repository/StepDurationCalibrationRepository';
import type { AdaptiveDutyCycleCalibration } from '@/Entity/AdaptiveDutyCycleCalibration';
import type { StepKey } from '@/Entity/Value/StepKey';

/**
 * ThrottleTestHarness - fakes shared by the throttle suites: one manual
 * clock (in the spirit of Symfony's MockClock: the time never moves on its
 * own) and a device signals stub whose state the test sets per case.
 */
export class PendingSleep {
    public readonly resolved: Promise<void>;
    public readonly durationMs: number;
    public readonly deadlineMs: number;
    private release: (() => void) | null = null;

    private constructor(durationMs: number, deadlineMs: number) {
        this.durationMs = durationMs;
        this.deadlineMs = deadlineMs;
        this.resolved = new Promise<void>((resolve) => {
            this.release = resolve;
        });
    }

    public static after(currentTimeMs: number, durationMs: number): PendingSleep {
        return new PendingSleep(durationMs, currentTimeMs + durationMs);
    }

    /** Whether the deadline is reached at the given time. */
    public isDueAt(currentTimeMs: number): boolean {
        return this.deadlineMs <= currentTimeMs;
    }

    public expire(): void {
        const release = this.release;
        this.release = null;
        release?.();
    }
}

/** The single manual test clock: now() only moves through advance(), sleep()
 * holds until its deadline is reached, and advance() expires every due sleep,
 * earliest deadline first. A zero-length sleep (or one whose deadline already
 * passed) resolves at once, like the real clock. The rendez-vous methods
 * (whenSleepRequested, whenHolding) replace the hold polling: a test waits
 * for the pass to reach its wait instead of probing for it. */
export class ManualClock implements Clock {
    private currentTimeMs = 0;
    private readonly sleeps: PendingSleep[] = [];
    private readonly requestedListeners: Array<(sleep: PendingSleep) => void> = [];
    private readonly holdingListeners: Array<(sleep: PendingSleep) => void> = [];

    public now(): number {
        return this.currentTimeMs;
    }

    public sleep(durationMs: number): Promise<void> {
        const sleep = PendingSleep.after(this.currentTimeMs, durationMs);
        this.sleeps.push(sleep);
        if (sleep.isDueAt(this.currentTimeMs)) {
            this.expireDueSleeps();

            return sleep.resolved;
        }
        this.resolveListeners(this.requestedListeners, sleep);
        this.resolveListeners(this.holdingListeners, sleep);

        return sleep.resolved;
    }

    /** Advances the time and expires every due sleep, earliest deadline first. */
    public advance(durationMs: number): void {
        this.currentTimeMs += durationMs;
        this.expireDueSleeps();
    }

    /** The sleeps the clock still holds: the cooldown tests read them. */
    public getPendingSleeps(): readonly PendingSleep[] {
        return [...this.sleeps];
    }

    /** Resolves on the next sleep the pass records, even a zero-length one:
     * the step-by-step landmark of a pass. */
    public whenSleepRequested(): Promise<PendingSleep> {
        return new Promise((resolve) => {
            this.requestedListeners.push(resolve);
        });
    }

    /** Resolves on the next sleep of a positive duration: the pass is held. */
    public whenHolding(): Promise<PendingSleep> {
        return new Promise((resolve) => {
            this.holdingListeners.push(resolve);
        });
    }

    private expireDueSleeps(): void {
        const due = this.sleeps
            .filter((sleep) => sleep.isDueAt(this.currentTimeMs))
            .sort((first, second) => first.deadlineMs - second.deadlineMs);
        for (const sleep of due) {
            const index = this.sleeps.indexOf(sleep);
            this.sleeps.splice(index, 1);
            sleep.expire();
        }
    }

    private resolveListeners(listeners: Array<(sleep: PendingSleep) => void>, sleep: PendingSleep): void {
        for (const listener of listeners) {
            listener(sleep);
        }
        listeners.length = 0;
    }
}

export class FakeDeviceStateReader extends SystemDeviceStateReader {
    private state: DeviceState;
    private chargingListeners: Array<() => void> = [];
    private coolingListeners: Array<() => void> = [];
    private holdingListeners: Array<() => void> = [];

    public constructor(state: DeviceState) {
        super();
        this.state = state;
    }

    public setState(state: DeviceState): void {
        this.state = state;
    }

    public override async read(): Promise<DeviceState> {
        return this.state;
    }

    /** The recorded wait: every registered listener resolves when the test
     * plugs the phone (plug()). */
    public override whenCharging(): Promise<void> {
        this.resolveListeners(this.holdingListeners);

        return new Promise((resolve) => {
            this.chargingListeners.push(resolve);
        });
    }

    /** The recorded wait: resolves at once when the current state is already
     * strictly colder than fromStatus, else when the test drops the thermal
     * status (emitThermalDrop()) - the abort signal unsubscribes like the
     * native event disposal would. */
    public override whenCooled(fromStatus: ThermalStatus, signal?: AbortSignal): Promise<void> {
        if (ThermalStatusMapper.isColderThan(this.state.thermalStatus, fromStatus)) {
            return Promise.resolve();
        }

        return new Promise((resolve) => {
            const release = (): void => {
                const index = this.coolingListeners.indexOf(release);
                if (index >= 0) {
                    this.coolingListeners.splice(index, 1);
                }
                signal?.removeEventListener('abort', release);
                resolve();
            };
            this.coolingListeners.push(release);
            signal?.addEventListener('abort', release, { once: true });
        });
    }

    /** Resolves when the pass registers a charger wait: the deterministic
     * rendez-vous of the hold tests. */
    public whenHoldingForCharging(): Promise<void> {
        return new Promise((resolve) => {
            this.holdingListeners.push(resolve);
        });
    }

    /** Test helper: drops the thermal status and resolves the registered
     * cooling waits, like the native level event would. */
    public emitThermalDrop(toStatus: ThermalStatus): void {
        this.setState(
            new DeviceState(
                new ThermalReading(toStatus, this.state.thermalHeadroom, this.state.isThermalHeadroomMeasured),
                new PowerReading(this.state.isCharging, this.state.isPowerSaverActive, this.state.batteryLevel),
                this.state.isRecordingInProgress,
                this.state.memory,
            ),
        );
        this.resolveListeners(this.coolingListeners);
    }

    /** How many cooling waits are still subscribed: the leak guard of the
     * probe tests. */
    public getNbCoolingListeners(): number {
        return this.coolingListeners.length;
    }

    /** Test helper: plugs the phone and resolves the registered waits. */
    public plug(): void {
        this.state = new DeviceState(
            new ThermalReading(this.state.thermalStatus, this.state.thermalHeadroom, this.state.isThermalHeadroomMeasured),
            new PowerReading(true, this.state.isPowerSaverActive, this.state.batteryLevel),
            this.state.isRecordingInProgress,
            this.state.memory,
        );
        this.resolveListeners(this.chargingListeners);
    }

    private resolveListeners(listeners: Array<() => void>): void {
        for (const listener of listeners) {
            listener();
        }
        listeners.length = 0;
    }
}

/** Nominal, on a full battery, no power saver, no recording, roomy memory:
 * the dosed baseline. */
export const nominalState = (): DeviceState => {
    return new DeviceState(
        new ThermalReading(ThermalStatus.Nominal, null, false),
        new PowerReading(false, false, 1.0),
        false,
        roomyMemory(),
    );
};

/** Nominal with a measured headroom sitting in the hysteresis band (between
 * the release 0.7 and the downgrade 0.8): neither cold nor strained. */
export const warmState = (): DeviceState => {
    return new DeviceState(
        new ThermalReading(ThermalStatus.Nominal, 0.75, true),
        new PowerReading(false, false, 1.0),
        false,
        roomyMemory(),
    );
};

export const roomyMemory = (): DeviceMemory => new DeviceMemory(8_000_000_000, 16_000_000_000, false, false);

export const memoryOf = (availableBytes: number, isUnderMemoryPressure = false): DeviceMemory => {
    return new DeviceMemory(availableBytes, 16_000_000_000, false, isUnderMemoryPressure);
};

export const pressuredMemory = (): DeviceMemory => memoryOf(3_000_000_000, true);

/** A profile store that never persists: load answers null, save echoes. */
export const makeSilentAdaptiveDutyCycleCalibrationRepository = (): AdaptiveDutyCycleCalibrationRepository =>
    ({
        getModelId: jest.fn((): string => 'test-model'),
        getPlatform: jest.fn((): string => 'test-platform'),
        loadCalibration: jest.fn(async (): Promise<AdaptiveDutyCycleCalibration | null> => null),
        saveCalibration: jest.fn(async (profile: AdaptiveDutyCycleCalibration): Promise<AdaptiveDutyCycleCalibration> => profile),
        deleteCalibration: jest.fn(async (): Promise<void> => undefined),
    }) as unknown as AdaptiveDutyCycleCalibrationRepository;

/** A duration store that never persists: medians stay empty, records vanish. */
export const makeSilentStepDurationCalibrationRepository = (): StepDurationCalibrationRepository =>
    ({
        recordFinishedJob: jest.fn(async (): Promise<void> => undefined),
        getMedians: jest.fn(async (): Promise<ReadonlyMap<StepKey, number>> => new Map()),
    }) as unknown as StepDurationCalibrationRepository;

/** One throttle over real collaborators, with the silent repository by default. */
export interface ThrottleParts {
    stepJobThrottler: StepJobThrottler;
}

export const makeStepJobThrottlerParts = (
    signals: SystemDeviceStateReader,
    pacePolicy: Policy,
    clock: Clock,
    reserver: Reserver,
    logger: AppLogger,
    activity?: PipelineActivity,
    repository: AdaptiveDutyCycleCalibrationRepository = makeSilentAdaptiveDutyCycleCalibrationRepository(),
    stepDurationRepository: StepDurationCalibrationRepository = makeSilentStepDurationCalibrationRepository(),
): ThrottleParts => {
    const stepJobThrottler = new StepJobThrottler(
        new JobAdmission(signals, pacePolicy, new Scheduler(signals, clock), reserver),
        new CooldownLearning(
            new Calculator(),
            new RatioAdjuster(new BrakeDetector()),
            repository,
            stepDurationRepository,
            () => new PassAccumulator(),
        ),
        new Telemetry(logger),
        clock,
        activity ?? new PipelineActivity(),
    );

    return { stepJobThrottler };
};

export const makeStepJobThrottler = (
    signals: SystemDeviceStateReader,
    pacePolicy: Policy,
    clock: Clock,
    reserver: Reserver,
    logger: AppLogger,
    activity?: PipelineActivity,
    repository?: AdaptiveDutyCycleCalibrationRepository,
): StepJobThrottler => makeStepJobThrottlerParts(signals, pacePolicy, clock, reserver, logger, activity, repository).stepJobThrottler;
