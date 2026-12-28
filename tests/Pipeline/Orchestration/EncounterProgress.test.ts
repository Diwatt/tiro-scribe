import { CursorUnit } from '@/Entity/Value/CursorUnit';
import { QueueItem } from '@/Entity/QueueItem';
import { QueueItemStatus } from '@/Entity/Value/QueueItemStatus';
import { StepKey } from '@/Entity/Value/StepKey';
import { EncounterProgress } from '@/Pipeline';

const makeItem = (step: StepKey, cursorUnit: CursorUnit, processingOffset: number, status = QueueItemStatus.Pending): QueueItem =>
    new QueueItem({ encounterId: 'enc-1', step, cursorUnit, processingOffset, status });

describe('EncounterProgress', () => {
    it('reads nothing done while no step is queued', () => {
        const progress = EncounterProgress.fromQueueItems([], 60_000, 0);

        expect(progress.getRatio()).toBe(0);
        expect(progress.getPercent()).toBe(0);
    });

    it('counts a completed step whole', () => {
        const progress = EncounterProgress.fromQueueItems(
            [makeItem(StepKey.Vad, CursorUnit.Ms, 0, QueueItemStatus.Completed)],
            60_000,
            0,
        );

        expect(progress.getStepRatio(StepKey.Vad)).toBe(1);
    });

    it('reads a stream step as its cursor over the recording duration', () => {
        const progress = EncounterProgress.fromQueueItems([makeItem(StepKey.Vad, CursorUnit.Ms, 15_000)], 60_000, 0);

        expect(progress.getStepRatio(StepKey.Vad)).toBe(0.25);
    });

    it('reads a per-segment step as its cursor over the planned segments', () => {
        const progress = EncounterProgress.fromQueueItems([makeItem(StepKey.Asr, CursorUnit.SegmentIndex, 3)], 60_000, 4);

        expect(progress.getStepRatio(StepKey.Asr)).toBe(0.75);
    });

    it('reads a clip-index step as zero until it completes', () => {
        const progress = EncounterProgress.fromQueueItems(
            [makeItem(StepKey.SpeakerAttribution, CursorUnit.ClipIndex, 5)],
            60_000,
            4,
        );

        expect(progress.getStepRatio(StepKey.SpeakerAttribution)).toBe(0);
    });

    it('reads zero when the total is unknown', () => {
        const progress = EncounterProgress.fromQueueItems([makeItem(StepKey.Asr, CursorUnit.SegmentIndex, 3)], 60_000, 0);

        expect(progress.getStepRatio(StepKey.Asr)).toBe(0);
    });

    it('caps a cursor past its total at a whole step', () => {
        const progress = EncounterProgress.fromQueueItems([makeItem(StepKey.Vad, CursorUnit.Ms, 90_000)], 60_000, 0);

        expect(progress.getStepRatio(StepKey.Vad)).toBe(1);
    });

    it('has no ratio for a step the encounter never queued', () => {
        const progress = EncounterProgress.fromQueueItems([makeItem(StepKey.Vad, CursorUnit.Ms, 0)], 60_000, 0);

        expect(progress.getStepRatio(StepKey.Asr)).toBeNull();
    });

    it('weighs the queued steps by their processing cost and floors the percent', () => {
        const progress = EncounterProgress.fromQueueItems(
            [
                makeItem(StepKey.Vad, CursorUnit.Ms, 0, QueueItemStatus.Completed),
                makeItem(StepKey.Segmenting, CursorUnit.SegmentIndex, 0, QueueItemStatus.Completed),
                makeItem(StepKey.Asr, CursorUnit.SegmentIndex, 1),
            ],
            60_000,
            3,
        );

        expect(progress.getRatio()).toBeCloseTo(53 / 138, 12);
        expect(progress.getPercent()).toBe(38);
    });

    it('reads the cheap stages alone at their own pace, without the ASR dilution', () => {
        const progress = EncounterProgress.fromQueueItems(
            [
                makeItem(StepKey.Vad, CursorUnit.Ms, 0, QueueItemStatus.Completed),
                makeItem(StepKey.Segmenting, CursorUnit.SegmentIndex, 0, QueueItemStatus.Completed),
            ],
            60_000,
            3,
        );

        expect(progress.getRatio()).toBe(1);
        expect(progress.getPercent()).toBe(100);
    });
});
