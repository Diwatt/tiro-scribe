import dayjs from 'dayjs';
import { CursorUnit } from '@/Entity/Value/CursorUnit';
import { Encounter } from '@/Entity/Encounter';
import { QueueItem } from '@/Entity/QueueItem';
import { QueueItemStatus } from '@/Entity/Value/QueueItemStatus';
import { StepKey } from '@/Entity/Value/StepKey';
import { Localization } from '@/Localization';
import { EncounterProgress, EncounterProgressInput } from '@/Pipeline';
import { AnalysisStageBuilder } from '@/ViewModel/Queue/AnalysisStageBuilder';
import { AnalysisStageStatus } from '@/ViewModel/Queue/Value/AnalysisStageStatus';

const localization = new Localization();
const ll = localization.getLL();
const builder = new AnalysisStageBuilder(localization);

const makeItem = (step: StepKey, processingOffset: number, status = QueueItemStatus.Pending): QueueItem =>
    new QueueItem({ encounterId: 'encounter-1', step, cursorUnit: CursorUnit.Ms, processingOffset, status });

const makeProgress = (items: QueueItem[]): EncounterProgress =>
    EncounterProgress.fromQueueItems(items, new EncounterProgressInput(new Encounter({ therapistId: 'therapist-1', uuid: 'enc-1', createdAt: dayjs.utc('2026-11-04T10:30:00Z'), totalDuration: 1_000 }).getTotalDuration(), 4));

const fullQueue = (): QueueItem[] => [
    makeItem(StepKey.Vad, 1_000, QueueItemStatus.Completed),
    makeItem(StepKey.AsrSegmentPlanning, 1_000, QueueItemStatus.Completed),
    makeItem(StepKey.Asr, 500),
    makeItem(StepKey.SpeakerAttribution, 0),
];

describe('AnalysisStageBuilder', () => {
    it('folds the voice steps into one stage and names every pipeline stage', () => {
        expect(AnalysisStageBuilder.STAGE_STEPS).toEqual([
            AnalysisStageBuilder.VOICE_STEPS,
            AnalysisStageBuilder.TEXT_STEPS,
            AnalysisStageBuilder.SPEAKER_STEPS,
            AnalysisStageBuilder.PROSODY_STEPS,
        ]);
        expect(builder.getStageTitle(StepKey.Vad)).toBe(ll.queue.voice());
        expect(builder.getStageTitle(StepKey.Asr)).toBe(ll.queue.text());
        expect(builder.getStageTitle(StepKey.SpeakerAttribution)).toBe(ll.queue.speakers());
    });

    it('reads one step group as done, running or todo', () => {
        const progress = makeProgress(fullQueue());

        expect(builder.getStage(AnalysisStageBuilder.VOICE_STEPS, progress, StepKey.Asr, '').state).toBe(
            AnalysisStageStatus.Done,
        );
        expect(builder.getStage(AnalysisStageBuilder.TEXT_STEPS, progress, StepKey.Asr, '').state).toBe(
            AnalysisStageStatus.Running,
        );
        expect(builder.getStage(AnalysisStageBuilder.SPEAKER_STEPS, progress, StepKey.Asr, '').state).toBe(
            AnalysisStageStatus.Todo,
        );
    });

    it('gives an unqueued stage the Todo state and keeps the caller detail', () => {
        const stage = builder.getStage(AnalysisStageBuilder.SPEAKER_STEPS, makeProgress([]), null, 'detail');

        expect(stage.title).toBe(ll.queue.speakers());
        expect(stage.detail).toBe('detail');
        expect(stage.state).toBe(AnalysisStageStatus.Todo);
    });

    it('marks a stage Done once its whole range completed', () => {
        const stage = builder.getStage(
            AnalysisStageBuilder.TEXT_STEPS,
            makeProgress([makeItem(StepKey.Asr, 1_000, QueueItemStatus.Completed)]),
            null,
            '',
        );

        expect(stage.state).toBe(AnalysisStageStatus.Done);
    });

    it('marks a stage Running while the worker runs one of its steps', () => {
        const stage = builder.getStage(
            AnalysisStageBuilder.VOICE_STEPS,
            makeProgress([makeItem(StepKey.Vad, 0), makeItem(StepKey.AsrSegmentPlanning, 0)]),
            StepKey.AsrSegmentPlanning,
            '',
        );

        expect(stage.state).toBe(AnalysisStageStatus.Running);
    });

    it('averages the ratios of the folded steps and returns null without any item', () => {
        const progress = makeProgress([
            makeItem(StepKey.Vad, 500, QueueItemStatus.Completed),
            makeItem(StepKey.AsrSegmentPlanning, 500, QueueItemStatus.Completed),
        ]);

        expect(builder.getStageRatio(progress, AnalysisStageBuilder.VOICE_STEPS)).toBe(1);
        expect(builder.getStageRatio(progress, AnalysisStageBuilder.SPEAKER_STEPS)).toBeNull();
    });
});
