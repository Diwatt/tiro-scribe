// dayjs utc plugin: the persisted stamp is built as UTC, like the entity's
import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import { AdaptiveDutyCycleCalibration } from '@/Entity/AdaptiveDutyCycleCalibration';
import type { PassAccumulator } from '../PassAccumulator';
import { LearnedRatio } from './LearnedRatio';
import { RtfBaseline } from './RtfBaseline';

dayjs.extend(utc);

/**
 * LearnedCalibration - the adaptive cooldown state of the device: the live
 * ratios per power bucket, the persisted buckets they fold into at pass end
 * (EMA; a first session adopts its ratio whole), the cold RTF baseline and
 * the last finalization stamp. Every transition answers a new value.
 */
export class LearnedCalibration {
    public static readonly MAX_RATIO = 0.5;
    public static readonly NEUTRAL_RATIO = 0.1;
    public static readonly EMA_ALPHA = 0.3;

    private constructor(
        public readonly chargingRatio: number,
        public readonly batteryRatio: number,
        public readonly persistedCharging: LearnedRatio,
        public readonly persistedBattery: LearnedRatio,
        public readonly baseline: RtfBaseline,
        public readonly updatedAtMs: number | null,
    ) {}

    public static neutral(): LearnedCalibration {
        return new LearnedCalibration(
            LearnedCalibration.NEUTRAL_RATIO,
            LearnedCalibration.NEUTRAL_RATIO,
            new LearnedRatio(LearnedCalibration.NEUTRAL_RATIO, 0),
            new LearnedRatio(LearnedCalibration.NEUTRAL_RATIO, 0),
            RtfBaseline.empty(),
            null,
        );
    }

    /** Seeds the state from a persisted calibration: clamped ratios, whole
     * sessions, a seeded baseline already frozen. */
    public static fromCalibration(calibration: AdaptiveDutyCycleCalibration | null): LearnedCalibration {
        if (calibration === null) {
            return LearnedCalibration.neutral();
        }
        const chargingRatio = LearnedCalibration.clampRatio(calibration.getChargingRatio());
        const batteryRatio = LearnedCalibration.clampRatio(calibration.getBatteryRatio());
        const chargingSessions = Math.max(0, Math.floor(calibration.getChargingSessionsObserved()));
        const batterySessions = Math.max(0, Math.floor(calibration.getBatterySessionsObserved()));
        const updatedAtMs = calibration.getUpdatedAt()?.valueOf() ?? null;

        return new LearnedCalibration(
            chargingRatio,
            batteryRatio,
            new LearnedRatio(chargingRatio, chargingSessions),
            new LearnedRatio(batteryRatio, batterySessions),
            RtfBaseline.frozenAt(calibration.getBaselineLongRtf()),
            updatedAtMs,
        );
    }

    public getRatioFor(isCharging: boolean): number {
        if (isCharging) {
            return this.chargingRatio;
        }

        return this.batteryRatio;
    }

    /** The persisted calibration of this state: the stamp is the last
     * finalization, or now when none ran yet. */
    public toCalibration(modelId: string, platform: string): AdaptiveDutyCycleCalibration {
        let updatedAt = dayjs.utc();
        if (this.updatedAtMs !== null) {
            updatedAt = dayjs.utc(this.updatedAtMs);
        }

        return new AdaptiveDutyCycleCalibration({
            modelId,
            platform,
            updatedAt,
            chargingRatio: this.chargingRatio,
            chargingSessionsObserved: this.persistedCharging.sessionsObserved,
            batteryRatio: this.batteryRatio,
            batterySessionsObserved: this.persistedBattery.sessionsObserved,
            baselineLongRtf: this.baseline.rtf,
        });
    }

    public withBaseline(baseline: RtfBaseline): LearnedCalibration {
        return new LearnedCalibration(
            this.chargingRatio,
            this.batteryRatio,
            this.persistedCharging,
            this.persistedBattery,
            baseline,
            this.updatedAtMs,
        );
    }

    /** End of pass: folds each observed power bucket into its persisted ratio
     * by EMA (a first session adopts the pass ratio whole), counts the
     * session and stamps the finalization. */
    public withFoldedPass(passAccumulator: PassAccumulator, nowMs: number): LearnedCalibration {
        let persistedCharging = this.persistedCharging;
        let chargingRatio = this.chargingRatio;
        if (passAccumulator.hasObservedJobs(true)) {
            chargingRatio = LearnedCalibration.foldRatio(
                chargingRatio,
                persistedCharging.ratio,
                persistedCharging.sessionsObserved,
            );
            persistedCharging = new LearnedRatio(chargingRatio, persistedCharging.sessionsObserved + 1);
        }
        let persistedBattery = this.persistedBattery;
        let batteryRatio = this.batteryRatio;
        if (passAccumulator.hasObservedJobs(false)) {
            batteryRatio = LearnedCalibration.foldRatio(
                batteryRatio,
                persistedBattery.ratio,
                persistedBattery.sessionsObserved,
            );
            persistedBattery = new LearnedRatio(batteryRatio, persistedBattery.sessionsObserved + 1);
        }

        return new LearnedCalibration(
            chargingRatio,
            batteryRatio,
            persistedCharging,
            persistedBattery,
            this.baseline,
            nowMs,
        );
    }

    /** Bench reset: neutral ratios, no sessions, empty baseline; the stamp stays. */
    public withLearningReset(): LearnedCalibration {
        return new LearnedCalibration(
            LearnedCalibration.NEUTRAL_RATIO,
            LearnedCalibration.NEUTRAL_RATIO,
            new LearnedRatio(LearnedCalibration.NEUTRAL_RATIO, 0),
            new LearnedRatio(LearnedCalibration.NEUTRAL_RATIO, 0),
            RtfBaseline.empty(),
            this.updatedAtMs,
        );
    }

    public withRatioFor(isCharging: boolean, ratio: number): LearnedCalibration {
        const clampedRatio = LearnedCalibration.clampRatio(ratio);
        if (isCharging) {
            return new LearnedCalibration(
                clampedRatio,
                this.batteryRatio,
                this.persistedCharging,
                this.persistedBattery,
                this.baseline,
                this.updatedAtMs,
            );
        }

        return new LearnedCalibration(
            this.chargingRatio,
            clampedRatio,
            this.persistedCharging,
            this.persistedBattery,
            this.baseline,
            this.updatedAtMs,
        );
    }

    private static clampRatio(ratio: number): number {
        return Math.round(Math.min(LearnedCalibration.MAX_RATIO, Math.max(0, ratio)) * 1000) / 1000;
    }

    private static foldRatio(passRatio: number, persistedRatio: number, sessionsObserved: number): number {
        if (sessionsObserved === 0) {
            return LearnedCalibration.clampRatio(passRatio);
        }

        return LearnedCalibration.clampRatio(
            persistedRatio + LearnedCalibration.EMA_ALPHA * (passRatio - persistedRatio),
        );
    }
}
