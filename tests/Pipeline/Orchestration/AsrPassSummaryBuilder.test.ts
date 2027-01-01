import { AdaptiveDutyCycleCalibration } from '@/Entity/AdaptiveDutyCycleCalibration';
import { ThermalStatus } from '@/Pipeline/DeviceState/Value/ThermalStatus';
import { AsrPassSummaryBuilder } from '@/Pipeline/Orchestration/AsrPassSummaryBuilder';
import { StepJobTiming } from '@/Pipeline/Step/Value/StepJobTiming';
import { SegmentPlace } from '@/Pipeline/Step/Value/SegmentPlace';
import { PassReport } from '@/Pipeline/Throttle/Value/PassReport';

const makeReport = (): PassReport =>
    new PassReport(
        { [ThermalStatus.Nominal]: 4 } as Readonly<Record<ThermalStatus, number>>,
        0.2,
        new AdaptiveDutyCycleCalibration({ modelId: 'iPad8,10', platform: 'iPadOS' }),
    );

describe('AsrPassSummaryBuilder', () => {
    it('builds the pass_summary of every encounter completed in the pass, once', () => {
        const builder = new AsrPassSummaryBuilder();
        builder.add(new StepJobTiming('enc-1', new SegmentPlace(0, 2, true, false), 20_000, 16_000, 0.8));
        builder.add(new StepJobTiming('enc-1', new SegmentPlace(1, 2, true, true), 5_000, 6_000, 1.2));
        builder.markEncounterCompleted('enc-1');

        const summaries = builder.buildCompletedPassSummaries(makeReport());

        expect(summaries).toHaveLength(1);
        expect(summaries[0]?.encounterUuid).toBe('enc-1');
        expect(summaries[0]?.nbSegments).toBe(2);
        expect(summaries[0]?.nbShortInterior).toBe(1);
        expect(summaries[0]?.overallRtf).toBeCloseTo(0.88);
        expect(summaries[0]?.longSegmentMedianRtf).toBe(0.8);
        expect(summaries[0]?.finalPauseRatio).toBe(0.2);
        expect(summaries[0]?.nbStepJobsByThermalStatus[ThermalStatus.Nominal]).toBe(4);
        expect(summaries[0]?.updatedCalibration.getModelId()).toBe('iPad8,10');
        expect(builder.buildCompletedPassSummaries(makeReport())).toEqual([]);
    });

    it('answers no summary for a completed encounter that transcribed nothing', () => {
        const builder = new AsrPassSummaryBuilder();
        builder.markEncounterCompleted('enc-empty');

        expect(builder.buildCompletedPassSummaries(makeReport())).toEqual([]);
    });

    it('ignores timings without an encounter or durations', () => {
        const builder = new AsrPassSummaryBuilder();
        builder.add(new StepJobTiming(null, new SegmentPlace(null, null, false, false), 20_000, 16_000, 0.8));
        builder.add(new StepJobTiming('enc-1', new SegmentPlace(null, null, false, false), null, null, null));
        builder.markEncounterCompleted('enc-1');

        expect(builder.buildCompletedPassSummaries(makeReport())).toEqual([]);
    });
});
