import dayjs from 'dayjs';
import { CursorUnit } from '@/Entity/Value/CursorUnit';
import { Encounter } from '@/Entity/Encounter';
import { QueueItem } from '@/Entity/QueueItem';
import { QueueItemStatus } from '@/Entity/Value/QueueItemStatus';
import { StepKey } from '@/Entity/Value/StepKey';
import { Localization } from '@/Localization';
import { EncounterProgress } from '@/Pipeline';
import { AnalysisStageBuilder } from '@/ViewData/Queue/AnalysisStageBuilder';
import { StageState } from '@/ViewData/Queue/StageState';

const localization = new Localization();
const ll = localization.getLL();
const builder = new AnalysisStageBuilder(localization);

const makeItem = (step: StepKey, processingOffset: number, status = QueueItemStatus.Pending): QueueItem =>
    new QueueItem({ encounterId: 'encounter-1', step, cursorUnit: CursorUnit.Ms, processingOffset, status });

const makeProgress = (items: QueueItem[]): EncounterProgress =>
    EncounterProgress.fromQueueItems(
        items,
        new Encounter({ therapistId: 'therapist-1', uuid: 'enc-1', createdAt: dayjs.utc('2026-11-04T10:30:00Z'), totalDuration: 1_000 }).getTotalDuration(),
        4,
    );

const fullQueue = (): QueueItem[] => [
    makeItem(StepKey.Vad, 1_000, QueueItemStatus.Completed),
    makeItem(StepKey.Segmenting, 1_000, QueueItemStatus.Completed),
    makeItem(StepKey.Asr, 500),
    makeItem(StepKey.SpeakerAttribution, 0),
];

describe('AnalysisStageBuilder', () => {
    it('folds the voice steps into one stage and names every pipeline stage', () => {
        expect(AnalysisStageBuilder.STAGE_STEPS).toEqual([
            AnalysisStageBuilder.VOICE_STEPS,
            AnalysisStageBuilder.TEXT_STEPS,
            AnalysisStageBuilder.SPEAKER_STEPS,
        ]);
        expect(builder.getStageTitleOf(StepKey.Vad)).toBe(ll.queue.voice());
        expect(builder.getStageTitleOf(StepKey.Asr)).toBe(ll.queue.text());
        expect(builder.getStageTitleOf(StepKey.SpeakerAttribution)).toBe(ll.queue.speakers());
    });

    it('builds the done, running and todo stages of a queued encounter', () => {
        const stages = builder.getStagesOf(makeProgress(fullQueue()), StepKey.Asr);

        expect(stages.map((stage) => stage.title)).toEqual([
            ll.queue.voice(),
            ll.queue.text(),
            ll.queue.speakers(),
        ]);
        expect(stages.map((stage) => stage.state)).toEqual([
            StageState.Done,
            StageState.Running,
            StageState.Todo,
        ]);
    });

    it('skips the stages the encounter never queued', () => {
        const stages = builder.getStagesOf(makeProgress([makeItem(StepKey.Vad, 500)]), StepKey.Vad);

        expect(stages.map((stage) => stage.title)).toEqual([ll.queue.voice()]);
    });

    it('gives an unqueued stage the Todo state and keeps the caller detail', () => {
        const stage = builder.getStageOf(AnalysisStageBuilder.SPEAKER_STEPS, makeProgress([]), null, 'detail');

        expect(stage.title).toBe(ll.queue.speakers());
        expect(stage.detail).toBe('detail');
        expect(stage.state).toBe(StageState.Todo);
    });

    it('marks a stage Done once its whole range completed', () => {
        const stage = builder.getStageOf(
            AnalysisStageBuilder.TEXT_STEPS,
            makeProgress([makeItem(StepKey.Asr, 1_000, QueueItemStatus.Completed)]),
            null,
            '',
        );

        expect(stage.state).toBe(StageState.Done);
    });

    it('marks a stage Running while the worker runs one of its steps', () => {
        const stage = builder.getStageOf(
            AnalysisStageBuilder.VOICE_STEPS,
            makeProgress([makeItem(StepKey.Vad, 0), makeItem(StepKey.Segmenting, 0)]),
            StepKey.Segmenting,
            '',
        );

        expect(stage.state).toBe(StageState.Running);
    });

    it('averages the ratios of the folded steps and returns null without any item', () => {
        const progress = makeProgress([
            makeItem(StepKey.Vad, 500, QueueItemStatus.Completed),
            makeItem(StepKey.Segmenting, 500, QueueItemStatus.Completed),
        ]);

        expect(builder.getStageRatioOf(progress, AnalysisStageBuilder.VOICE_STEPS)).toBe(1);
        expect(builder.getStageRatioOf(progress, AnalysisStageBuilder.SPEAKER_STEPS)).toBeNull();
    });
});
