import { Container } from '@/Core/Container';
import { BrakeDetector } from './BrakeDetector';
import type { PassAccumulator } from './PassAccumulator';
import { Adjustment } from './Value/Adjustment';
import { LearnedCalibration } from './Value/LearnedCalibration';
import type { Observation } from './Value/Observation';
import { RatioChange } from './Value/RatioChange';
import { RatioChangeReason } from './Value/RatioChangeReason';
import { RtfBaseline } from './Value/RtfBaseline';

/**
 * RatioAdjuster - the AIMD cooldown rule, pure and IO-free: brake fast (+0.10,
 * hold-off armed) on a brake reason, else promote slowly (−0.05 after six
 * stable jobs, never inside a hold-off). It holds no memory.
 */
export class RatioAdjuster {
    public static readonly BRAKE_STEP = 0.1;
    public static readonly PROMOTION_STEP = 0.05;
    public static readonly STABLE_JOBS_FOR_PROMOTION = 6;
    public static readonly HOLD_OFF_JOBS_AFTER_BRAKE = 6;
    public static readonly RTF_DRIFT_MIN_NEW_LONG_SEGMENTS = 3;

    public constructor(private readonly brakeDetector: BrakeDetector) {}

    public adjust(observation: Observation, passAccumulator: PassAccumulator, learnedCalibration: LearnedCalibration): Adjustment {
        const isCharging = observation.deviceStateAfter.isCharging;
        passAccumulator.countJob(isCharging);
        const longSegmentRtf = this.getLongSegmentRtfOf(observation);
        const withSegment = this.saveLongSegment(longSegmentRtf, observation, passAccumulator, learnedCalibration);
        const hasRtfDrifted = this.shouldBrakeForRtfDrift(longSegmentRtf, passAccumulator, withSegment);
        const brakeReason = this.brakeDetector.detect(observation, passAccumulator, hasRtfDrifted);
        if (brakeReason !== null) {
            passAccumulator.startHoldOff(RatioAdjuster.HOLD_OFF_JOBS_AFTER_BRAKE);
            if (brakeReason === RatioChangeReason.RtfDrift) {
                passAccumulator.consumeRtfDriftWindow();
            }

            return this.applyBrake(brakeReason, isCharging, withSegment);
        }
        if (passAccumulator.hasHoldOff()) {
            passAccumulator.consumeHoldOffJob();

            return new Adjustment(withSegment, null);
        }
        const stableStreak = passAccumulator.countStableJob();
        if (stableStreak < RatioAdjuster.STABLE_JOBS_FOR_PROMOTION) {
            return new Adjustment(withSegment, null);
        }
        passAccumulator.restartStableCount();

        return this.applyPromotion(isCharging, withSegment);
    }

    private applyBrake(
        reason: RatioChangeReason,
        isCharging: boolean,
        learnedCalibration: LearnedCalibration,
    ): Adjustment {
        const fromRatio = learnedCalibration.getRatioFor(isCharging);
        const toRatio = Math.min(LearnedCalibration.MAX_RATIO, fromRatio + RatioAdjuster.BRAKE_STEP);
        const nextCalibration = learnedCalibration.withRatioFor(isCharging, toRatio);
        if (toRatio === fromRatio) {
            return new Adjustment(nextCalibration, null);
        }

        return new Adjustment(nextCalibration, new RatioChange(fromRatio, toRatio, reason));
    }

    private applyPromotion(isCharging: boolean, learnedCalibration: LearnedCalibration): Adjustment {
        const fromRatio = learnedCalibration.getRatioFor(isCharging);
        const toRatio = Math.max(0, fromRatio - RatioAdjuster.PROMOTION_STEP);
        const nextCalibration = learnedCalibration.withRatioFor(isCharging, toRatio);
        if (toRatio === fromRatio) {
            return new Adjustment(nextCalibration, null);
        }

        return new Adjustment(nextCalibration, new RatioChange(fromRatio, toRatio, RatioChangeReason.StablePromotion));
    }

    /** The RTF of a new long segment, null when the job carried no long ASR
     * timing: a non-ASR job never evaluates RTF drift. */
    private getLongSegmentRtfOf(observation: Observation): number | null {
        const timing = observation.finishedStepJob.timing;
        if (timing === null || timing.audioDurationMs === null || timing.transcribeMs === null) {
            return null;
        }
        if (timing.audioDurationMs < RtfBaseline.LONG_SEGMENT_MIN_MS) {
            return null;
        }

        return timing.transcribeMs / timing.audioDurationMs;
    }

    /** Whether this job answers a new long segment drifted past the baseline
     * with a fresh window since the last RTF-drift brake. */
    private shouldBrakeForRtfDrift(
        longSegmentRtf: number | null,
        passAccumulator: PassAccumulator,
        learnedCalibration: LearnedCalibration,
    ): boolean {
        if (longSegmentRtf === null) {
            return false;
        }
        if (passAccumulator.getNbLongSegmentsSinceRtfBrake() < RatioAdjuster.RTF_DRIFT_MIN_NEW_LONG_SEGMENTS) {
            return false;
        }

        return learnedCalibration.baseline.hasDrifted(
            passAccumulator.getRecentLongRtfs(),
            passAccumulator.getNbLongSegmentsSeen(),
        );
    }

    /** Saves one long segment: the pass window always, the cold baseline
     * sample while it is unfrozen and the reading is Nominal. */
    private saveLongSegment(
        rtf: number | null,
        observation: Observation,
        passAccumulator: PassAccumulator,
        learnedCalibration: LearnedCalibration,
    ): LearnedCalibration {
        if (rtf === null) {
            return learnedCalibration;
        }
        passAccumulator.addLongSegmentRtf(rtf);
        const baseline = learnedCalibration.baseline.withLongSegment(
            rtf,
            observation.deviceStateAfter.thermalStatus,
        );

        return learnedCalibration.withBaseline(baseline);
    }
}

Container.register(RatioAdjuster, () => new RatioAdjuster(Container.get(BrakeDetector)));
