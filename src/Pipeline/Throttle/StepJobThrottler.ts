import { Container } from '@/Core/Container';
import type { AdaptiveDutyCycleCalibration } from '@/Entity/AdaptiveDutyCycleCalibration';
import type { ExecutionMode } from '@/Entity/Value/ExecutionMode';
import { AdaptiveDutyCycleCalibrationRepository } from '@/Repository/AdaptiveDutyCycleCalibrationRepository';
import { StepDurationCalibrationRepository } from '@/Repository/StepDurationCalibrationRepository';
import type { Clock } from '../Clock';
import { SystemDeviceStateReader } from '../DeviceState/SystemDeviceStateReader';
import { DeviceState } from '../DeviceState/Value/DeviceState';
import { PipelineActivity } from '../Orchestration/PipelineActivity';
import { ActivityWait } from '../Orchestration/Value/ActivityWait';
import type { FinishedStepJob } from '../Orchestration/Value/FinishedStepJob';
import { SystemClock } from '../SystemClock';
import { Calculator } from './Cooldown/Calculator';
import { PassAccumulator } from './Cooldown/PassAccumulator';
import { RatioAdjuster } from './Cooldown/RatioAdjuster';
import { Cooldown } from './Cooldown/Value/Cooldown';
import { Debt } from './Cooldown/Value/Debt';
import { LearnedCalibration } from './Cooldown/Value/LearnedCalibration';
import { Observation } from './Cooldown/Value/Observation';
import { Policy } from './Pace/Policy';
import type { GrantedPace } from './Pace/Value/GrantedPace';
import { GrantedThermalPace } from './Pace/Value/GrantedThermalPace';
import type { PaceDecision } from './Pace/Value/PaceDecision';
import { StrainLatch } from './Pace/Value/StrainLatch';
import { Scheduler } from './Postponement/Scheduler';
import { CoolingRecheck } from './Postponement/Value/CoolingRecheck';
import type { Postponement } from './Postponement/Value/Postponement';
import { ResumeCondition } from './Postponement/Value/ResumeCondition';
import { WaitReason } from './Postponement/Value/WaitReason';
import { Reserver } from './Resource/Reserver';
import type { ReservationAttempt } from './Resource/Value/ReservationAttempt';
import { Telemetry } from './Telemetry';
import { Grant } from './Value/Grant';
import { JobSlot } from './Value/JobSlot';
import { PassReport } from './Value/PassReport';
import type { Permission } from './Value/Permission';
import { Refusal } from './Value/Refusal';
import type { StepDemand } from './Value/StepDemand';
import { Verdict } from './Value/Verdict';

/**
 * StepJobThrottler - the admission desk the pipeline worker asks before every job.
 * This is the only class of the folder holding memory, in named values: job slot,
 * cooldown debt, cooling recheck, strain latch, granted thermal pace, last cooldown,
 * learned calibration and pass accumulator. The worker knows this class only.
 */
export class StepJobThrottler {
    private jobSlot = JobSlot.free();
    private cooldownDebt = Debt.none();
    private coolingRecheck = CoolingRecheck.initial();
    private strainLatch = StrainLatch.released();
    private grantedThermalPace: GrantedThermalPace | null = null;
    private lastCooldown = new Cooldown(Calculator.NORMAL_FACTOR, 0);
    private learnedCalibration = LearnedCalibration.neutral();
    private passAccumulator: PassAccumulator;

    public constructor(
        private readonly deviceStateReader: SystemDeviceStateReader,
        private readonly pacePolicy: Policy,
        private readonly postponementScheduler: Scheduler,
        private readonly resourceReserver: Reserver,
        private readonly cooldownCalculator: Calculator,
        private readonly cooldownRatioAdjuster: RatioAdjuster,
        private readonly calibrationRepository: AdaptiveDutyCycleCalibrationRepository,
        private readonly stepDurationRepository: StepDurationCalibrationRepository,
        private readonly telemetry: Telemetry,
        private readonly clock: Clock,
        private readonly activity: PipelineActivity,
        private readonly createPassAccumulator: () => PassAccumulator,
    ) {
        this.passAccumulator = this.createPassAccumulator();
    }

    /** @throws {PipelineException} When a job is already in flight: the
     * worker asks one job at a time, a second request is a bug. */
    public async askPermission(requirements: StepDemand, mode: ExecutionMode): Promise<Permission> {
        this.jobSlot.assertFree();
        const deviceState = await this.deviceStateReader.read();
        this.activity.setLastDeviceState(deviceState);
        const ruling = this.pacePolicy.decide(deviceState, mode, this.strainLatch);
        this.strainLatch = ruling.strainLatch;
        const decision = ruling.decision;
        this.announceThermalPaceChange(decision, deviceState);
        if (this.coolingRecheck.isArmed) {
            const nextCoolingRecheck = this.coolingRecheck.withOutcome(decision);
            this.telemetry.logCoolingRecheck(this.coolingRecheck, nextCoolingRecheck, decision);
            this.coolingRecheck = nextCoolingRecheck;
        }
        const remainingCooldownMs = this.getRemainingCooldownMs(ruling.isCooldownWaived);
        const permission = await this.decidePermission(requirements, decision, deviceState, remainingCooldownMs);
        this.telemetry.logPermission(permission, deviceState, decision, remainingCooldownMs);

        return permission;
    }

    /** Closes the finished job: cooldown computed, debt charged, ratio adjuster fed,
     * telemetry logged. @throws {PipelineException} When no job is running. */
    public async reportFinished(finishedStepJob: FinishedStepJob): Promise<void> {
        const pace = this.jobSlot.getRunningPace();
        this.activity.setLastJob(finishedStepJob);
        this.resourceReserver.release();
        const deviceStateAfter = await this.readDeviceStateAfterJob();
        this.lastCooldown = this.cooldownCalculator.compute(
            pace,
            finishedStepJob.durationMs,
            deviceStateAfter,
            this.learnedCalibration.getRatioFor(deviceStateAfter.isCharging),
        );
        this.jobSlot = this.jobSlot.withFree();
        this.cooldownDebt = Debt.until(this.clock.now() + this.lastCooldown.durationMs);
        this.passAccumulator.countThermalStatus(deviceStateAfter.thermalStatus);
        const observation = new Observation(
            finishedStepJob,
            deviceStateAfter,
            this.coolingRecheck.hasWaitedSinceLastJob,
        );
        this.coolingRecheck = this.coolingRecheck.withJobFinished();
        const adjustment = this.cooldownRatioAdjuster.adjust(
            observation,
            this.passAccumulator,
            this.learnedCalibration,
        );
        this.learnedCalibration = adjustment.learnedCalibration;
        this.telemetry.logFinished(
            finishedStepJob,
            pace,
            deviceStateAfter,
            this.lastCooldown,
            adjustment,
            this.passAccumulator,
        );
        if (finishedStepJob.succeeded) {
            await this.recordStepDuration(finishedStepJob);
        }
    }

    /** Unloads the listed capabilities after a stale-session failure; a failed
     * unload only logs - the job's own failure handling continues either way. */
    public async unloadCapabilitiesForStaleSession(capabilities: readonly string[]): Promise<void> {
        try {
            await this.resourceReserver.unloadCapabilities(capabilities);
            this.telemetry.logStaleCapabilityUnload(capabilities);
        } catch (error: unknown) {
            this.telemetry.logStaleCapabilityUnloadFailure(capabilities, error);
        }
    }

    /** The pass ended: folds and persists the profile, then answers the pass
     * report whose calibration is the folded one. */
    public async endPass(): Promise<PassReport> {
        this.jobSlot = this.jobSlot.withFree();
        this.coolingRecheck = this.coolingRecheck.withDisarmed();
        this.resourceReserver.release();
        await this.resourceReserver.releaseModels();
        this.learnedCalibration = this.learnedCalibration.withFoldedPass(this.passAccumulator, this.clock.now());
        const passReport = this.buildPassReport();
        this.passAccumulator = this.createPassAccumulator();
        try {
            await this.calibrationRepository.saveCalibration(passReport.calibration);
        } catch (error: unknown) {
            this.telemetry.logCalibrationSaveFailure(error);
        }

        return passReport;
    }

    /** The loaded calibration seeds the learning; null starts neutral. */
    public restoreCalibration(calibration: AdaptiveDutyCycleCalibration | null): void {
        this.learnedCalibration = LearnedCalibration.fromCalibration(calibration);
    }

    /** Bench reset: the ratios, sessions and baseline restart neutral; the
     * cooling recheck, the strain latch and the cooldown debt stay untouched. */
    public resetLearning(): void {
        this.learnedCalibration = this.learnedCalibration.withLearningReset();
        this.passAccumulator = this.createPassAccumulator();
    }

    /** The learned calibration as the persisted entity, stamped with this
     * device identity. */
    public getCalibration(): AdaptiveDutyCycleCalibration {
        return this.learnedCalibration.toCalibration(
            this.calibrationRepository.getModelId(),
            this.calibrationRepository.getPlatform(),
        );
    }

    private announceThermalPaceChange(decision: PaceDecision, deviceState: DeviceState): void {
        if (decision.verdict !== Verdict.Granted) {
            return;
        }
        const grantedThermalPace = new GrantedThermalPace(deviceState.thermalStatus, decision.pace);
        if (this.grantedThermalPace?.equals(grantedThermalPace)) {
            return;
        }
        this.telemetry.logThermalPaceChange(this.grantedThermalPace, grantedThermalPace, deviceState);
        this.grantedThermalPace = grantedThermalPace;
    }

    private buildPassReport(): PassReport {
        return new PassReport(
            this.passAccumulator.getNbJobsByThermalStatus(),
            this.lastCooldown.factor,
            this.getCalibration(),
        );
    }

    /** The permission of a decided request: refusal, wait on the resume
     * condition or remaining cooldown, else resource reservation. */
    private async decidePermission(
        requirements: StepDemand,
        decision: PaceDecision,
        deviceState: DeviceState,
        remainingCooldownMs: number,
    ): Promise<Permission> {
        if (decision.verdict === Verdict.Refused) {
            return new Refusal(decision.reason);
        }
        if (decision.verdict === Verdict.Waiting) {
            const postponement = this.postponementScheduler.scheduleFor(
                decision,
                deviceState,
                this.coolingRecheck.delayMs,
            );
            if (decision.resumeWhen === ResumeCondition.DeviceCooled) {
                this.coolingRecheck = this.coolingRecheck.withArmed();
            }

            return this.postpone(postponement);
        }
        if (remainingCooldownMs > 0) {
            return this.postpone(this.postponementScheduler.scheduleCooldown(remainingCooldownMs));
        }

        return this.reserveGranted(requirements, decision, deviceState);
    }

    private getRemainingCooldownMs(isCooldownWaived: boolean): number {
        if (isCooldownWaived) {
            return 0;
        }

        return this.cooldownDebt.getRemainingMs(this.clock.now());
    }

    /** One wait, described once: the overlay's metadata and the answer handed
     * to the worker come from the same value; the trigger that ends a cooling
     * wait lands in the cooling recheck for the next feedback log. */
    private postpone(postponement: Postponement): Postponement {
        if (postponement.resumeWhen === ResumeCondition.DeviceCooled) {
            void postponement.elapsed.then((trigger) => {
                this.coolingRecheck = this.coolingRecheck.withTrigger(trigger);
            });
        }
        this.activity.setWait(ActivityWait.ofPostponement(postponement, this.clock.now()));

        return postponement;
    }

    /** A failing read never breaks the close-out: it answers the unknown
     * state, and the cooldown falls back to the full one. */
    private async readDeviceStateAfterJob(): Promise<DeviceState> {
        try {
            return await this.deviceStateReader.read();
        } catch (error: unknown) {
            this.telemetry.logPostJobReadFailure(error);

            return DeviceState.unknown();
        }
    }

    /** Reserves the granted job: the slot holds the reservation while the
     * reserver readies the models, and only a reservation marks the job
     * running. A shortage or a failure leaves no phantom job. */
    /** Feeds the progress forecast with the job's duration: a cache write, a
     * failure never breaks the job's closing. */
    private async recordStepDuration(finishedStepJob: FinishedStepJob): Promise<void> {
        try {
            await this.stepDurationRepository.recordFinishedJob(finishedStepJob.step, finishedStepJob.durationMs);
        } catch (error: unknown) {
            this.telemetry.logCalibrationSaveFailure(error);
        }
    }

    private async reserveGranted(
        requirements: StepDemand,
        decision: GrantedPace,
        deviceState: DeviceState,
    ): Promise<Permission> {
        this.jobSlot = this.jobSlot.withReserving();
        let attempt: ReservationAttempt;
        try {
            attempt = await this.resourceReserver.reserve(requirements, deviceState);
        } catch (error) {
            this.jobSlot = this.jobSlot.withFree();

            throw error;
        }
        if (attempt.verdict === Verdict.Waiting) {
            this.jobSlot = this.jobSlot.withFree();
            if (attempt.reason === WaitReason.MemoryInsufficient) {
                this.telemetry.logMemoryWait(deviceState);
            }

            return this.postpone(this.postponementScheduler.scheduleResourceRetry(attempt.reason));
        }
        const pace = decision.pace;
        this.jobSlot = this.jobSlot.withRunning(pace);
        this.activity.setPace(pace);

        return new Grant(attempt.target, attempt.models);
    }
}

Container.register(
    StepJobThrottler,
    () =>
        new StepJobThrottler(
            Container.get(SystemDeviceStateReader),
            Container.get(Policy),
            Container.get(Scheduler),
            Container.get(Reserver),
            Container.get(Calculator),
            Container.get(RatioAdjuster),
            Container.get(AdaptiveDutyCycleCalibrationRepository),
            Container.get(StepDurationCalibrationRepository),
            Container.get(Telemetry),
            Container.get(SystemClock),
            Container.get(PipelineActivity),
            Container.factory(PassAccumulator),
        ),
);
