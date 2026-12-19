import { Container } from '@/Core/Container';
import { BrakeDetector } from './BrakeDetector';
import type { PassTally } from './PassTally';
import { Adjustment } from './Value/Adjustment';
import { LearnedCalibration } from './Value/LearnedCalibration';
import type { Observation } from './Value/Observation';
import { RatioChange } from './Value/RatioChange';
import { RatioChangeReason } from './Value/RatioChangeReason';
import { RtfBaseline } from './Value/RtfBaseline';

/**
 * Governor - the AIMD cooldown rule, pure and IO-free: brake fast (+0.10,
 * hold-off armed) on a brake reason, else promote slowly (−0.05 after six
 * stable jobs, never inside a hold-off). It holds no memory.
 */
export class Governor {
    public static readonly BRAKE_STEP = 0.1;
    public static readonly PROMOTION_STEP = 0.05;
    public static readonly STABLE_JOBS_FOR_PROMOTION = 6;
    public static readonly HOLD_OFF_JOBS_AFTER_BRAKE = 6;

    public constructor(private readonly brakeDetector: BrakeDetector) {}

    public adjust(observation: Observation, passTally: PassTally, learnedCalibration: LearnedCalibration): Adjustment {
        const isCharging = observation.deviceStateAfter.isCharging;
        passTally.countJob(isCharging);
        const withSegment = this.recordLongSegment(observation, passTally, learnedCalibration);
        const hasRtfDrifted = withSegment.baseline.hasDrifted(
            passTally.getRecentLongRtfs(),
            passTally.getNbLongSegmentsSeen(),
        );
        const brakeReason = this.brakeDetector.detect(observation, passTally, hasRtfDrifted);
        if (brakeReason !== null) {
            passTally.startHoldOff(Governor.HOLD_OFF_JOBS_AFTER_BRAKE);

            return this.applyBrake(brakeReason, isCharging, withSegment);
        }
        if (passTally.hasHoldOff()) {
            passTally.consumeHoldOffJob();

            return new Adjustment(withSegment, null);
        }
        const stableStreak = passTally.countStableJob();
        if (stableStreak < Governor.STABLE_JOBS_FOR_PROMOTION) {
            return new Adjustment(withSegment, null);
        }
        passTally.restartStableCount();

        return this.applyPromotion(isCharging, withSegment);
    }

    private applyBrake(
        reason: RatioChangeReason,
        isCharging: boolean,
        learnedCalibration: LearnedCalibration,
    ): Adjustment {
        const fromRatio = learnedCalibration.getRatioFor(isCharging);
        const toRatio = Math.min(LearnedCalibration.MAX_RATIO, fromRatio + Governor.BRAKE_STEP);
        const nextCalibration = learnedCalibration.withRatioFor(isCharging, toRatio);
        if (toRatio === fromRatio) {
            return new Adjustment(nextCalibration, null);
        }

        return new Adjustment(nextCalibration, new RatioChange(fromRatio, toRatio, reason));
    }

    private applyPromotion(isCharging: boolean, learnedCalibration: LearnedCalibration): Adjustment {
        const fromRatio = learnedCalibration.getRatioFor(isCharging);
        const toRatio = Math.max(0, fromRatio - Governor.PROMOTION_STEP);
        const nextCalibration = learnedCalibration.withRatioFor(isCharging, toRatio);
        if (toRatio === fromRatio) {
            return new Adjustment(nextCalibration, null);
        }

        return new Adjustment(nextCalibration, new RatioChange(fromRatio, toRatio, RatioChangeReason.StablePromotion));
    }

    /** Registers one long segment: the pass window always, the cold baseline
     * sample while it is unfrozen and the reading is Nominal. */
    private recordLongSegment(
        observation: Observation,
        passTally: PassTally,
        learnedCalibration: LearnedCalibration,
    ): LearnedCalibration {
        const timing = observation.finishedStepJob.timing;
        if (timing === null || timing.audioDurationMs === null || timing.transcribeMs === null) {
            return learnedCalibration;
        }
        if (timing.audioDurationMs < RtfBaseline.LONG_SEGMENT_MIN_MS) {
            return learnedCalibration;
        }
        const rtf = timing.transcribeMs / timing.audioDurationMs;
        passTally.addLongSegmentRtf(rtf);
        const baseline = learnedCalibration.baseline.withLongSegment(
            rtf,
            observation.deviceStateAfter.thermalStatus,
        );

        return learnedCalibration.withBaseline(baseline);
    }
}

Container.register(Governor, () => new Governor(Container.get(BrakeDetector)));
