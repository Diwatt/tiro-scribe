import dayjs from 'dayjs';
import { AdaptiveDutyCycleCalibration } from '@/Entity/AdaptiveDutyCycleCalibration';
import { PassAccumulator } from '@/Pipeline/Throttle/Cooldown/PassAccumulator';
import { LearnedCalibration } from '@/Pipeline/Throttle/Cooldown/Value/LearnedCalibration';
import { RtfBaseline } from '@/Pipeline/Throttle/Cooldown/Value/RtfBaseline';

const calibrationOf = (overrides: Record<string, unknown> = {}): AdaptiveDutyCycleCalibration =>
    new AdaptiveDutyCycleCalibration({
        modelId: 'iPad8,10',
        platform: 'iPadOS',
        updatedAt: dayjs.utc('2026-12-19T00:00:00.000Z'),
        chargingRatio: 0.3,
        chargingSessionsObserved: 2,
        batteryRatio: 0.1,
        batterySessionsObserved: 0,
        baselineLongRtf: 0.9,
        ...overrides,
    });

describe('LearnedCalibration', () => {
    it('starts neutral with no sessions, no baseline and no stamp', () => {
        const calibration = LearnedCalibration.neutral();

        expect(calibration.chargingRatio).toBe(LearnedCalibration.NEUTRAL_RATIO);
        expect(calibration.batteryRatio).toBe(LearnedCalibration.NEUTRAL_RATIO);
        expect(calibration.persistedCharging.sessionsObserved).toBe(0);
        expect(calibration.persistedBattery.sessionsObserved).toBe(0);
        expect(calibration.baseline.rtf).toBeNull();
        expect(calibration.updatedAtMs).toBeNull();
    });

    it('seeds from a persisted calibration: clamped ratios, whole sessions, frozen baseline, stamp', () => {
        const calibration = LearnedCalibration.fromCalibration(
            calibrationOf({
                chargingRatio: 0.9,
                chargingSessionsObserved: 2.9,
                batteryRatio: -0.4,
                batterySessionsObserved: -3,
            }),
        );

        expect(calibration.chargingRatio).toBe(LearnedCalibration.MAX_RATIO);
        expect(calibration.persistedCharging.sessionsObserved).toBe(2);
        expect(calibration.batteryRatio).toBe(0);
        expect(calibration.persistedBattery.sessionsObserved).toBe(0);
        expect(calibration.baseline.isFrozen).toBe(true);
        expect(calibration.baseline.rtf).toBe(0.9);
        expect(calibration.updatedAtMs).toBe(dayjs.utc('2026-12-19T00:00:00.000Z').valueOf());
    });

    it('starts neutral from a null calibration', () => {
        expect(LearnedCalibration.fromCalibration(null).chargingRatio).toBe(LearnedCalibration.NEUTRAL_RATIO);
        expect(LearnedCalibration.fromCalibration(null).updatedAtMs).toBeNull();
    });

    it('keeps the charging and battery ratios independent', () => {
        const calibration = LearnedCalibration.neutral().withRatioFor(true, 0.2);

        expect(calibration.getRatioFor(true)).toBe(0.2);
        expect(calibration.getRatioFor(false)).toBe(LearnedCalibration.NEUTRAL_RATIO);
    });

    it('rounds and clamps the ratio it sets to its bucket only', () => {
        const calibration = LearnedCalibration.neutral().withRatioFor(false, 0.12345);

        expect(calibration.getRatioFor(false)).toBe(0.123);
        expect(calibration.getRatioFor(true)).toBe(LearnedCalibration.NEUTRAL_RATIO);
        expect(LearnedCalibration.neutral().withRatioFor(true, 0.9).getRatioFor(true)).toBe(LearnedCalibration.MAX_RATIO);
        expect(LearnedCalibration.neutral().withRatioFor(true, -1).getRatioFor(true)).toBe(0);
    });

    it('replaces the baseline', () => {
        const baseline = RtfBaseline.frozenAt(0.75);
        const calibration = LearnedCalibration.neutral().withBaseline(baseline);

        expect(calibration.baseline).toBe(baseline);
    });

    it('folds a pass into the persisted profile by EMA and counts the session', () => {
        const accumulator = new PassAccumulator();
        accumulator.countJob(true);
        const calibration = LearnedCalibration.fromCalibration(calibrationOf()).withRatioFor(true, 0.4);

        const folded = calibration.withFoldedPass(accumulator, 123456);

        expect(folded.chargingRatio).toBeCloseTo(0.33);
        expect(folded.persistedCharging.sessionsObserved).toBe(2 + 1);
        expect(folded.persistedBattery.sessionsObserved).toBe(0);
        expect(folded.baseline.rtf).toBe(0.9);
        expect(folded.updatedAtMs).toBe(123456);
    });

    it('folds only the power buckets the pass observed', () => {
        const accumulator = new PassAccumulator();
        accumulator.countJob(false);
        const calibration = LearnedCalibration.fromCalibration(calibrationOf()).withRatioFor(true, 0.5);

        const folded = calibration.withFoldedPass(accumulator, 123456);

        expect(folded.chargingRatio).toBe(0.5);
        expect(folded.persistedCharging.sessionsObserved).toBe(2);
        expect(folded.batteryRatio).toBe(0.1);
        expect(folded.persistedBattery.sessionsObserved).toBe(1);
    });

    it('adopts the first observed pass whole and counts it', () => {
        const accumulator = new PassAccumulator();
        accumulator.countJob(false);
        const calibration = LearnedCalibration.neutral().withRatioFor(false, 0.25);

        const folded = calibration.withFoldedPass(accumulator, 123456);

        expect(folded.batteryRatio).toBe(0.25);
        expect(folded.persistedBattery.sessionsObserved).toBe(1);
    });

    it('resets the learning to neutral and keeps the stamp', () => {
        const calibration = LearnedCalibration.fromCalibration(calibrationOf());
        const reset = calibration.withLearningReset();

        expect(reset.chargingRatio).toBe(LearnedCalibration.NEUTRAL_RATIO);
        expect(reset.batteryRatio).toBe(LearnedCalibration.NEUTRAL_RATIO);
        expect(reset.persistedCharging.sessionsObserved).toBe(0);
        expect(reset.persistedBattery.sessionsObserved).toBe(0);
        expect(reset.baseline.rtf).toBeNull();
        expect(reset.updatedAtMs).toBe(calibration.updatedAtMs);
    });

    it('builds the persisted calibration with the stamp it carries', () => {
        const calibration = LearnedCalibration.fromCalibration(calibrationOf());
        const entity = calibration.toCalibration('iPad8,10', 'iPadOS');

        expect(entity.getModelId()).toBe('iPad8,10');
        expect(entity.getPlatform()).toBe('iPadOS');
        expect(entity.getChargingRatio()).toBe(0.3);
        expect(entity.getChargingSessionsObserved()).toBe(2);
        expect(entity.getBatteryRatio()).toBe(0.1);
        expect(entity.getBatterySessionsObserved()).toBe(0);
        expect(entity.getBaselineLongRtf()).toBe(0.9);
        expect(entity.getUpdatedAt().valueOf()).toBe(dayjs.utc('2026-12-19T00:00:00.000Z').valueOf());
    });

    it('stamps the persisted calibration with now when none ran yet', () => {
        const entity = LearnedCalibration.neutral().toCalibration('iPad8,10', 'iPadOS');

        expect(Math.abs(entity.getUpdatedAt().valueOf() - Date.now())).toBeLessThan(5000);
    });
});
