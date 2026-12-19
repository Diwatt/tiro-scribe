import { StepKey } from '@/Entity/StepKey';
import { DeviceState } from '@/Pipeline/DeviceState/Value/DeviceState';
import { ThermalStatus } from '@/Pipeline/DeviceState/Value/ThermalStatus';
import { FinishedStepJob } from '@/Pipeline/Orchestration/Value/FinishedStepJob';
import { StepJobTiming } from '@/Pipeline/Step/Value/StepJobTiming';
import { BrakeDetector } from '@/Pipeline/Throttle/Cooldown/BrakeDetector';
import { Governor } from '@/Pipeline/Throttle/Cooldown/Governor';
import { PassTally } from '@/Pipeline/Throttle/Cooldown/PassTally';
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
        overrides.thermalStatus ?? ThermalStatus.Nominal,
        overrides.thermalHeadroom ?? null,
        overrides.isThermalHeadroomMeasured ?? false,
        false,
        overrides.isCharging ?? true,
        overrides.isPowerSaverActive ?? false,
        overrides.batteryLevel ?? 0.8,
        null,
    );

const timingOf = (audioDurationMs: number | null, transcribeMs: number | null): StepJobTiming | null => {
    if (audioDurationMs === null || transcribeMs === null) {
        return null;
    }

    return new StepJobTiming(null, null, null, false, false, audioDurationMs, transcribeMs, transcribeMs / audioDurationMs);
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

interface GovernorState {
    governor: Governor;
    tally: PassTally;
    calibration: LearnedCalibration;
}

const initialGovernorState = (): GovernorState => ({
    governor: new Governor(new BrakeDetector()),
    tally: new PassTally(),
    calibration: LearnedCalibration.neutral(),
});

const adjust = (state: GovernorState, observation: Observation): Adjustment => {
    const adjustment = state.governor.adjust(observation, state.tally, state.calibration);
    state.calibration = adjustment.learnedCalibration;

    return adjustment;
};

const runStableJobs = (state: GovernorState, nbJobs: number): void => {
    for (let index = 0; index < nbJobs; index += 1) {
        adjust(state, observationOf());
    }
};

describe('Governor', () => {
    it('counts a job with unknown thermal toward its charging bucket without braking', () => {
        const state = initialGovernorState();

        for (let index = 0; index < 6; index += 1) {
            adjust(state, observationOf({ thermalStatus: ThermalStatus.Unknown }));
        }

        expect(state.calibration.getRatioFor(true)).toBe(0.05);
    });

    it('promotes 0.10 -> 0.05 -> 0.00 after six stable jobs each time', () => {
        const state = initialGovernorState();

        runStableJobs(state, 6);
        expect(state.calibration.getRatioFor(true)).toBe(0.05);

        runStableJobs(state, 6);
        expect(state.calibration.getRatioFor(true)).toBe(0);

        runStableJobs(state, 6);
        expect(state.calibration.getRatioFor(true)).toBe(0);
    });

    it('answers the promotion adjustment with its reason', () => {
        const state = initialGovernorState();
        let adjustment: Adjustment | null = null;

        for (let index = 0; index < 6; index += 1) {
            adjustment = adjust(state, observationOf());
        }

        expect(adjustment?.change?.fromRatio).toBe(0.1);
        expect(adjustment?.change?.toRatio).toBe(0.05);
        expect(adjustment?.change?.reason).toBe(RatioChangeReason.StablePromotion);
    });

    it('brakes +0.10 on a thermal rise and holds off promotion for six jobs', () => {
        const state = initialGovernorState();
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
        const state = initialGovernorState();

        const adjustment = adjust(state, observationOf({}, null, null, true));

        expect(adjustment.change?.reason).toBe(RatioChangeReason.DeviceCooled);
        expect(state.calibration.getRatioFor(true)).toBe(0.2);
    });

    it('brakes on a measured headroom past the strain threshold, never on an estimated one', () => {
        const measured = initialGovernorState();
        const estimated = initialGovernorState();

        const measuredAdjustment = adjust(
            measured,
            observationOf({ thermalHeadroom: 0.8, isThermalHeadroomMeasured: true }),
        );
        const estimatedAdjustment = adjust(
            estimated,
            observationOf({ thermalHeadroom: 0.8, isThermalHeadroomMeasured: false }),
        );

        expect(measuredAdjustment.change?.reason).toBe(RatioChangeReason.HeadroomStrain);
        expect(estimatedAdjustment.change).toBeNull();
        expect(estimated.calibration.getRatioFor(true)).toBe(0.1);
    });

    it('brakes under power saver', () => {
        const state = initialGovernorState();

        const adjustment = adjust(state, observationOf({ isPowerSaverActive: true }));

        expect(adjustment.change?.reason).toBe(RatioChangeReason.PowerSaver);
        expect(state.calibration.getRatioFor(true)).toBe(0.2);
    });

    it('brakes on a long-segment RTF drift past +25 % of the cold baseline', () => {
        const state = initialGovernorState();
        for (let index = 0; index < 6; index += 1) {
            adjust(state, observationOf({}, 20_000, 20_000));
        }
        expect(state.calibration.baseline.rtf).toBe(1);

        const firstDrifted = adjust(state, observationOf({}, 20_000, 26_000));
        const secondDrifted = adjust(state, observationOf({}, 20_000, 26_000));

        expect(firstDrifted.change?.reason).not.toBe(RatioChangeReason.RtfDrift);
        expect(secondDrifted.change?.reason).toBe(RatioChangeReason.RtfDrift);
    });

    it('never lets short segments pollute the baseline or the drift', () => {
        const state = initialGovernorState();

        for (let index = 0; index < 8; index += 1) {
            adjust(state, observationOf({}, 2_000, 14_800));
        }

        expect(state.calibration.baseline.rtf).toBeNull();
        expect(state.tally.getRecentLongRtf()).toBeNull();
    });

    it('keeps the charging and battery buckets independent', () => {
        const state = initialGovernorState();

        adjust(state, observationOf());
        adjust(state, observationOf({ thermalStatus: ThermalStatus.Light }));

        expect(state.calibration.getRatioFor(true)).toBe(0.2);
        expect(state.calibration.getRatioFor(false)).toBe(0.1);

        runStableJobs(state, 6);
        // the battery bucket never saw a job: still neutral
        expect(state.calibration.getRatioFor(false)).toBe(0.1);
    });

    it('records no change when the brake hits the ratio ceiling', () => {
        const state = initialGovernorState();
        state.calibration = LearnedCalibration.neutral().withRatioFor(true, LearnedCalibration.MAX_RATIO);

        const adjustment = adjust(state, observationOf({ thermalStatus: ThermalStatus.Light }));

        expect(adjustment.change).toBeNull();
        expect(state.calibration.getRatioFor(true)).toBe(LearnedCalibration.MAX_RATIO);
    });
});
