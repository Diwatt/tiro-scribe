import { StepKey } from '@/Entity/Value/StepKey';
import { DeviceState } from '@/Pipeline/DeviceState/Value/DeviceState';
import { PowerReading } from '@/Pipeline/DeviceState/Value/PowerReading';
import { ThermalReading } from '@/Pipeline/DeviceState/Value/ThermalReading';
import { ThermalStatus } from '@/Pipeline/DeviceState/Value/ThermalStatus';
import { FinishedStepJob } from '@/Pipeline/Orchestration/Value/FinishedStepJob';
import { SegmentPlace } from '@/Pipeline/Step/Value/SegmentPlace';
import { StepJobTiming } from '@/Pipeline/Step/Value/StepJobTiming';
import { BrakeDetector } from '@/Pipeline/Throttle/Cooldown/BrakeDetector';
import { RatioAdjuster } from '@/Pipeline/Throttle/Cooldown/RatioAdjuster';
import { PassAccumulator } from '@/Pipeline/Throttle/Cooldown/PassAccumulator';
import { Adjustment } from '@/Pipeline/Throttle/Cooldown/Value/Adjustment';
import { LearnedCalibration } from '@/Pipeline/Throttle/Cooldown/Value/LearnedCalibration';
import { Observation } from '@/Pipeline/Throttle/Cooldown/Value/Observation';
import { RatioChangeReason } from '@/Pipeline/Throttle/Cooldown/Value/RatioChangeReason';

interface StateOverrides {
    thermalStatus?: ThermalStatus;
    thermalHeadroom?: number | null;
    isThermalHeadroomMeasured?: boolean;
    isCharging?: boolean;
    isPowerSaverActive?: boolean;
    batteryLevel?: number | null;
}

const stateOf = (overrides: StateOverrides = {}): DeviceState =>
    new DeviceState(
        new ThermalReading(overrides.thermalStatus ?? ThermalStatus.Nominal, overrides.thermalHeadroom ?? null, overrides.isThermalHeadroomMeasured ?? false),
        new PowerReading(overrides.isCharging ?? true, overrides.isPowerSaverActive ?? false, overrides.batteryLevel ?? 0.8),
        false,
        null,
    );

const timingOf = (audioDurationMs: number | null, transcribeMs: number | null): StepJobTiming | null => {
    if (audioDurationMs === null || transcribeMs === null) {
        return null;
    }

    return new StepJobTiming(
        null,
        new SegmentPlace(null, null, false, false),
        audioDurationMs,
        transcribeMs,
        transcribeMs / audioDurationMs,
    );
};

const observationOf = (
    overrides: StateOverrides = {},
    audioDurationMs: number | null = null,
    transcribeMs: number | null = null,
    hasCooledWait = false,
): Observation =>
    new Observation(
        new FinishedStepJob(StepKey.Asr, 1000, true, timingOf(audioDurationMs, transcribeMs)),
        stateOf(overrides),
        hasCooledWait,
    );

interface RatioAdjusterState {
    adjuster: RatioAdjuster;
    accumulator: PassAccumulator;
    calibration: LearnedCalibration;
}

const initialRatioAdjusterState = (): RatioAdjusterState => ({
    adjuster: new RatioAdjuster(new BrakeDetector()),
    accumulator: new PassAccumulator(),
    calibration: LearnedCalibration.neutral(),
});

const adjust = (state: RatioAdjusterState, observation: Observation): Adjustment => {
    const adjustment = state.adjuster.adjust(observation, state.accumulator, state.calibration);
    state.calibration = adjustment.learnedCalibration;

    return adjustment;
};

const runStableJobs = (state: RatioAdjusterState, nbJobs: number): void => {
    for (let index = 0; index < nbJobs; index += 1) {
        adjust(state, observationOf());
    }
};

describe('RatioAdjuster', () => {
    it('counts a job with unknown thermal toward its charging bucket without braking', () => {
        const state = initialRatioAdjusterState();

        for (let index = 0; index < 6; index += 1) {
            adjust(state, observationOf({ thermalStatus: ThermalStatus.Unknown }));
        }

        expect(state.calibration.getRatioFor(true)).toBe(0.05);
    });

    it('promotes 0.10 -> 0.05 -> 0.00 after six stable jobs each time', () => {
        const state = initialRatioAdjusterState();

        runStableJobs(state, 6);
        expect(state.calibration.getRatioFor(true)).toBe(0.05);

        runStableJobs(state, 6);
        expect(state.calibration.getRatioFor(true)).toBe(0);

        runStableJobs(state, 6);
        expect(state.calibration.getRatioFor(true)).toBe(0);
    });

    it('answers the promotion adjustment with its reason', () => {
        const state = initialRatioAdjusterState();
        let adjustment: Adjustment | null = null;

        for (let index = 0; index < 6; index += 1) {
            adjustment = adjust(state, observationOf());
        }

        expect(adjustment?.change?.fromRatio).toBe(0.1);
        expect(adjustment?.change?.toRatio).toBe(0.05);
        expect(adjustment?.change?.reason).toBe(RatioChangeReason.StablePromotion);
    });

    it('brakes +0.10 on a thermal rise and holds off promotion for six jobs', () => {
        const state = initialRatioAdjusterState();
        adjust(state, observationOf());
        const brake = adjust(state, observationOf({ thermalStatus: ThermalStatus.Light }));

        expect(brake.change?.fromRatio).toBe(0.1);
        expect(brake.change?.toRatio).toBe(0.2);
        expect(brake.change?.reason).toBe(RatioChangeReason.ThermalRise);

        runStableJobs(state, 6);
        expect(state.calibration.getRatioFor(true)).toBe(0.2);

        runStableJobs(state, 6);
        expect(state.calibration.getRatioFor(true)).toBe(0.15);
    });

    it('brakes on a DeviceCooled wait even on a stable reading', () => {
        const state = initialRatioAdjusterState();

        const adjustment = adjust(state, observationOf({}, null, null, true));

        expect(adjustment.change?.reason).toBe(RatioChangeReason.DeviceCooled);
        expect(state.calibration.getRatioFor(true)).toBe(0.2);
    });

    it('brakes on a measured headroom past the strain threshold, never on an estimated one', () => {
        const measured = initialRatioAdjusterState();
        const estimated = initialRatioAdjusterState();

        const measuredAdjustment = adjust(
            measured,
            observationOf({ thermalHeadroom: 0.81, isThermalHeadroomMeasured: true }),
        );
        const estimatedAdjustment = adjust(
            estimated,
            observationOf({ thermalHeadroom: 0.81, isThermalHeadroomMeasured: false }),
        );

        expect(measuredAdjustment.change?.reason).toBe(RatioChangeReason.HeadroomStrain);
        expect(estimatedAdjustment.change).toBeNull();
        expect(estimated.calibration.getRatioFor(true)).toBe(0.1);
    });

    it('does not brake on the warm Pixel 10a headroom (nominal, 0.74)', () => {
        const state = initialRatioAdjusterState();

        const adjustment = adjust(
            state,
            observationOf({ thermalHeadroom: 0.74, isThermalHeadroomMeasured: true }),
        );

        expect(adjustment.change).toBeNull();
        expect(state.calibration.getRatioFor(true)).toBe(0.1);
    });

    it('brakes under power saver', () => {
        const state = initialRatioAdjusterState();

        const adjustment = adjust(state, observationOf({ isPowerSaverActive: true }));

        expect(adjustment.change?.reason).toBe(RatioChangeReason.PowerSaver);
        expect(state.calibration.getRatioFor(true)).toBe(0.2);
    });

    it('brakes on a long-segment RTF drift past +25 % of the cold baseline', () => {
        const state = initialRatioAdjusterState();
        for (let index = 0; index < 6; index += 1) {
            adjust(state, observationOf({}, 20_000, 20_000));
        }
        expect(state.calibration.baseline.rtf).toBe(1);

        const firstDrifted = adjust(state, observationOf({}, 20_000, 26_000));
        const secondDrifted = adjust(state, observationOf({}, 20_000, 26_000));

        expect(firstDrifted.change?.reason).not.toBe(RatioChangeReason.RtfDrift);
        expect(secondDrifted.change?.reason).toBe(RatioChangeReason.RtfDrift);
    });

    it('never brakes for RTF drift on jobs without a new long ASR segment', () => {
        const state = initialRatioAdjusterState();
        for (let index = 0; index < 6; index += 1) {
            adjust(state, observationOf({}, 20_000, 20_000));
        }
        const driftedBrakes: Adjustment[] = [];
        for (let index = 0; index < 3; index += 1) {
            const adjustment = adjust(state, observationOf({}, 20_000, 26_000));
            if (adjustment.change?.reason === RatioChangeReason.RtfDrift) {
                driftedBrakes.push(adjustment);
            }
        }

        expect(driftedBrakes).toHaveLength(1);

        const nonAsrJob = new Observation(
            new FinishedStepJob(StepKey.Prosody, 1_000, true, null),
            stateOf(),
            false,
        );
        for (let index = 0; index < 8; index += 1) {
            expect(adjust(state, nonAsrJob).change?.reason).not.toBe(RatioChangeReason.RtfDrift);
        }
        for (let index = 0; index < 2; index += 1) {
            const shortSegment = adjust(state, observationOf({}, 2_000, 14_800));
            expect(shortSegment.change?.reason).not.toBe(RatioChangeReason.RtfDrift);
        }
    });

    it('waits three new long segments after an RTF-drift brake before braking again', () => {
        const state = initialRatioAdjusterState();
        for (let index = 0; index < 6; index += 1) {
            adjust(state, observationOf({}, 20_000, 20_000));
        }
        const brakeIndexes: number[] = [];
        for (let index = 0; index < 5; index += 1) {
            const adjustment = adjust(state, observationOf({}, 20_000, 26_000));
            if (adjustment.change?.reason === RatioChangeReason.RtfDrift) {
                brakeIndexes.push(index);
            }
        }

        expect(brakeIndexes).toEqual([1, 4]);
        // the six stable cold jobs promoted 0.10 -> 0.05, then two brakes: 0.05 -> 0.15 -> 0.25
        expect(state.calibration.getRatioFor(true)).toBeCloseTo(0.25);
    });

    it('never lets short segments pollute the baseline or the drift', () => {
        const state = initialRatioAdjusterState();

        for (let index = 0; index < 8; index += 1) {
            adjust(state, observationOf({}, 2_000, 14_800));
        }

        expect(state.calibration.baseline.rtf).toBeNull();
        expect(state.accumulator.getRecentLongRtf()).toBeNull();
    });

    it('keeps the charging and battery buckets independent', () => {
        const state = initialRatioAdjusterState();

        adjust(state, observationOf());
        adjust(state, observationOf({ thermalStatus: ThermalStatus.Light }));

        expect(state.calibration.getRatioFor(true)).toBe(0.2);
        expect(state.calibration.getRatioFor(false)).toBe(0.1);

        runStableJobs(state, 6);
        // the battery bucket never saw a job: still neutral
        expect(state.calibration.getRatioFor(false)).toBe(0.1);
    });

    it('answers no change when the brake hits the ratio ceiling', () => {
        const state = initialRatioAdjusterState();
        state.calibration = LearnedCalibration.neutral().withRatioFor(true, LearnedCalibration.MAX_RATIO);

        const adjustment = adjust(state, observationOf({ thermalStatus: ThermalStatus.Light }));

        expect(adjustment.change).toBeNull();
        expect(state.calibration.getRatioFor(true)).toBe(LearnedCalibration.MAX_RATIO);
    });
});
