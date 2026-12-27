import dayjs from 'dayjs';
import { CursorUnit } from '@/Entity/CursorUnit';
import { Encounter } from '@/Entity/Encounter';
import { QueueItem } from '@/Entity/QueueItem';
import { QueueItemStatus } from '@/Entity/QueueItemStatus';
import { StepKey } from '@/Entity/StepKey';
import { Localization } from '@/Localization';
import { EncounterProgress } from '@/Pipeline';
import { EncounterScreenDisplay } from '@/Screen/Display/Encounter/EncounterScreenDisplay';
import { TurnTimingResolver } from '@/Screen/Display/Encounter/TurnTimingResolver';
import { AnalysisStageBuilder } from '@/Screen/Display/Queue/AnalysisStageBuilder';
import { QueueDisplay } from '@/Screen/Display/Queue/QueueDisplay';
import { StageState } from '@/Screen/Display/Queue/StageState';
import { QueuedEncounterProgress } from '@/State/QueuedEncounterProgress';

const localization = new Localization();
const display = new QueueDisplay(
    localization,
    new EncounterScreenDisplay(localization, new TurnTimingResolver()),
    new AnalysisStageBuilder(localization),
);

const createdAt = dayjs.utc('2026-11-04T10:30:00.000Z');
const createdAtLabel = createdAt.local().format('dddd D MMM · HH:mm');

const makeItem = (step: StepKey, cursorUnit: CursorUnit, processingOffset: number, status = QueueItemStatus.Pending): QueueItem =>
    new QueueItem({ step, cursorUnit, processingOffset, status });

const makeQueued = (items: QueueItem[], runningStep: StepKey | null): QueuedEncounterProgress =>
    new QueuedEncounterProgress(
        new Encounter({ uuid: 'enc-1', createdAt, totalDuration: 3_120_000 }),
        EncounterProgress.fromQueueItems(items, 3_120_000, 4),
        runningStep,
    );

const fullQueue = (): QueueItem[] => [
    makeItem(StepKey.Vad, CursorUnit.Ms, 0, QueueItemStatus.Completed),
    makeItem(StepKey.Segmenting, CursorUnit.SegmentIndex, 4, QueueItemStatus.Completed),
    makeItem(StepKey.Asr, CursorUnit.SegmentIndex, 1),
    makeItem(StepKey.SpeakerAttribution, CursorUnit.ClipIndex, 0),
];

describe('QueueDisplay', () => {
    it('details the running encounter with the stage of its running step', () => {
        expect(display.getRunningDetailOf(makeQueued(fullQueue(), StepKey.Asr))).toBe('Text');
    });

    it('folds the segment plan into the voice stage', () => {
        expect(display.getRunningDetailOf(makeQueued(fullQueue(), StepKey.Segmenting))).toBe('Voice');
    });

    it('names the speaker stage', () => {
        expect(display.getRunningDetailOf(makeQueued(fullQueue(), StepKey.SpeakerAttribution))).toBe('Speakers');
    });

    it('details nothing for an encounter the worker is not on', () => {
        expect(display.getRunningDetailOf(makeQueued(fullQueue(), null))).toBe('');
    });

    it('builds the running encounter with done, running and todo stages', () => {
        const running = display.getRunningEncounterOf(makeQueued(fullQueue(), StepKey.Asr));

        expect(running.label).toBe(createdAtLabel);
        expect(running.duration).toBe('52 min');
        expect(running.stages.map((stage) => stage.state)).toEqual([StageState.Done, StageState.Running, StageState.Todo]);
        expect(running.runningProgress).toBe(0.25);
    });

    it('skips the stages the encounter never queued', () => {
        const running = display.getRunningEncounterOf(
            makeQueued([makeItem(StepKey.Vad, CursorUnit.Ms, 0)], StepKey.Vad),
        );

        expect(running.stages.map((stage) => stage.title)).toEqual(['Voice']);
    });

    it('reads no running progress for an encounter the worker is not on', () => {
        expect(display.getRunningEncounterOf(makeQueued(fullQueue(), null)).runningProgress).toBe(0);
    });

    it('lists the waiting encounters by date, duration and pending state', () => {
        const waiting = display.getWaitingEncountersOf([makeQueued(fullQueue(), null)]);

        expect(waiting).toHaveLength(1);
        expect(waiting[0].id).toBe('enc-1');
        expect(waiting[0].label).toBe(createdAtLabel);
        expect(waiting[0].detail).toBe('52 min · pending');
        expect(waiting[0].isInterrupted()).toBe(false);
    });
});
