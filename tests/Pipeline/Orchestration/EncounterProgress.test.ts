import { CursorUnit } from '@/Entity/Value/CursorUnit';
import { QueueItem } from '@/Entity/QueueItem';
import { QueueItemStatus } from '@/Entity/Value/QueueItemStatus';
import { StepKey } from '@/Entity/Value/StepKey';
import { ActivityStepJob, EncounterProgress, EncounterProgressInput } from '@/Pipeline';

const makeItem = (step: StepKey, cursorUnit: CursorUnit, processingOffset: number, status = QueueItemStatus.Pending): QueueItem =>
    new QueueItem({ encounterId: 'enc-1', step, cursorUnit, processingOffset, status });

const durationsOf = (entries: ReadonlyArray<readonly [StepKey, number]>): ReadonlyMap<StepKey, number> =>
    new Map(entries);

describe('EncounterProgress', () => {
    it('reads nothing done while no step is queued', () => {
        const progress = EncounterProgress.fromQueueItems([], new EncounterProgressInput(60_000, 0));

        expect(progress.getRatio()).toBe(0);
        expect(progress.getPercent()).toBe(0);
        expect(progress.getRemainingMs()).toBe(0);
    });

    it('counts a completed step whole', () => {
        const progress = EncounterProgress.fromQueueItems(
            [makeItem(StepKey.Vad, CursorUnit.Ms, 0, QueueItemStatus.Completed)],
            new EncounterProgressInput(60_000, 0),
        );

        expect(progress.getStepRatio(StepKey.Vad)).toBe(1);
    });

    it('reads a stream step as its cursor over the recording duration', () => {
        const progress = EncounterProgress.fromQueueItems(
            [makeItem(StepKey.Vad, CursorUnit.Ms, 15_000)],
            new EncounterProgressInput(60_000, 0),
        );

        expect(progress.getStepRatio(StepKey.Vad)).toBe(0.25);
    });

    it('reads a per-segment step as its cursor over the planned segments', () => {
        const progress = EncounterProgress.fromQueueItems(
            [makeItem(StepKey.Asr, CursorUnit.SegmentIndex, 3)],
            new EncounterProgressInput(60_000, 4),
        );

        expect(progress.getStepRatio(StepKey.Asr)).toBe(0.75);
    });

    it('reads a per-segment step as zero while no segment is planned yet', () => {
        const progress = EncounterProgress.fromQueueItems(
            [makeItem(StepKey.Asr, CursorUnit.SegmentIndex, 3)],
            new EncounterProgressInput(60_000, 0),
        );

        expect(progress.getStepRatio(StepKey.Asr)).toBe(0);
    });

    it('reads a one-job clip step as zero until it completes', () => {
        const progress = EncounterProgress.fromQueueItems(
            [makeItem(StepKey.SpeakerAttribution, CursorUnit.ClipIndex, 0)],
            new EncounterProgressInput(60_000, 4),
        );

        expect(progress.getStepRatio(StepKey.SpeakerAttribution)).toBe(0);
    });

    it('caps a cursor past its total at a whole step', () => {
        const progress = EncounterProgress.fromQueueItems(
            [makeItem(StepKey.Vad, CursorUnit.Ms, 90_000)],
            new EncounterProgressInput(60_000, 0),
        );

        expect(progress.getStepRatio(StepKey.Vad)).toBe(1);
    });

    it('has no ratio for a step the encounter never queued', () => {
        const progress = EncounterProgress.fromQueueItems(
            [makeItem(StepKey.Vad, CursorUnit.Ms, 0)],
            new EncounterProgressInput(60_000, 0),
        );

        expect(progress.getStepRatio(StepKey.Asr)).toBeNull();
    });

    it('weighs the queued steps by their forecasted duration and floors the percent', () => {
        const input = new EncounterProgressInput(60_000, 3).withExpectedMsByStep(
            durationsOf([
                [StepKey.Vad, 1_000],
                [StepKey.AsrSegmentPlanning, 0],
                [StepKey.Asr, 3_000],
            ]),
        );
        const progress = EncounterProgress.fromQueueItems(
            [
                makeItem(StepKey.Vad, CursorUnit.Ms, 0, QueueItemStatus.Completed),
                makeItem(StepKey.AsrSegmentPlanning, CursorUnit.SegmentIndex, 0, QueueItemStatus.Completed),
                makeItem(StepKey.Asr, CursorUnit.SegmentIndex, 1),
            ],
            input,
        );

        expect(progress.getRatio()).toBeCloseTo(0.5, 12);
        expect(progress.getPercent()).toBe(50);
        expect(progress.getRemainingMs()).toBe(2_000);
    });

    it('keeps a zero-weight step out of the percentage and the remaining time', () => {
        const input = new EncounterProgressInput(60_000, 1).withExpectedMsByStep(
            durationsOf([
                [StepKey.Vad, 1_000],
                [StepKey.EmbeddingIndex, 0],
            ]),
        );
        const progress = EncounterProgress.fromQueueItems(
            [
                makeItem(StepKey.Vad, CursorUnit.Ms, 0, QueueItemStatus.Completed),
                makeItem(StepKey.EmbeddingIndex, CursorUnit.ClipIndex, 0),
            ],
            input,
        );

        expect(progress.getRatio()).toBe(1);
        expect(progress.getPercent()).toBe(100);
        expect(progress.getRemainingMs()).toBe(0);
    });

    it('falls back to the plain mean when no step carries a forecasted duration', () => {
        const progress = EncounterProgress.fromQueueItems(
            [
                makeItem(StepKey.Vad, CursorUnit.Ms, 0, QueueItemStatus.Completed),
                makeItem(StepKey.Asr, CursorUnit.SegmentIndex, 1),
            ],
            new EncounterProgressInput(60_000, 4),
        );

        expect(progress.getRatio()).toBeCloseTo((1 + 0.25) / 2, 12);
    });

    it('advances a running one-job step with the time elapsed, capped at 95% of the job', () => {
        const input = new EncounterProgressInput(60_000, 0)
            .withExpectedMsByStep(durationsOf([[StepKey.SpeakerAttribution, 1_000]]))
            .withRunningJob(new ActivityStepJob('enc-1', StepKey.SpeakerAttribution, 0, 10_000), 10_400);

        const progress = EncounterProgress.fromQueueItems(
            [makeItem(StepKey.SpeakerAttribution, CursorUnit.ClipIndex, 0)],
            input,
        );

        expect(progress.getStepRatio(StepKey.SpeakerAttribution)).toBeCloseTo(0.4, 12);
        const capped = EncounterProgress.fromQueueItems(
            [makeItem(StepKey.SpeakerAttribution, CursorUnit.ClipIndex, 0)],
            input.withRunningJob(new ActivityStepJob('enc-1', StepKey.SpeakerAttribution, 0, 10_000), 30_000),
        );
        expect(capped.getStepRatio(StepKey.SpeakerAttribution)).toBeCloseTo(0.95, 12);
    });

    it('advances a running multi-job step by the elapsed share of one job', () => {
        const input = new EncounterProgressInput(60_000, 4)
            .withExpectedMsByStep(durationsOf([[StepKey.Asr, 4_000]]))
            .withRunningJob(new ActivityStepJob('enc-1', StepKey.Asr, 0, 10_000), 10_500);

        const progress = EncounterProgress.fromQueueItems(
            [makeItem(StepKey.Asr, CursorUnit.SegmentIndex, 0)],
            input,
        );

        expect(progress.getStepRatio(StepKey.Asr)).toBeCloseTo(0.5 / 4, 12);
    });

    it('does not advance a step the running job does not belong to', () => {
        const input = new EncounterProgressInput(60_000, 4)
            .withExpectedMsByStep(durationsOf([[StepKey.Asr, 4_000]]))
            .withRunningJob(new ActivityStepJob('enc-1', StepKey.Vad, 0, 0), 2_000);

        const progress = EncounterProgress.fromQueueItems(
            [makeItem(StepKey.Asr, CursorUnit.SegmentIndex, 0)],
            input,
        );

        expect(progress.getStepRatio(StepKey.Asr)).toBe(0);
    });

    it('never reads below the percentage floor', () => {
        const progress = EncounterProgress.fromQueueItems(
            [makeItem(StepKey.Asr, CursorUnit.SegmentIndex, 1)],
            new EncounterProgressInput(60_000, 4).withMinimumPercent(60),
        );

        expect(progress.getRatio()).toBeCloseTo(0.25, 12);
        expect(progress.getPercent()).toBe(60);
    });
});
