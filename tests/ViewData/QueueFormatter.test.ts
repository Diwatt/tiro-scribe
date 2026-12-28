import dayjs from 'dayjs';
import { CursorUnit } from '@/Entity/Value/CursorUnit';
import { Encounter } from '@/Entity/Encounter';
import { QueueItem } from '@/Entity/QueueItem';
import { QueueItemStatus } from '@/Entity/Value/QueueItemStatus';
import { StepKey } from '@/Entity/Value/StepKey';
import { Localization } from '@/Localization';
import { EncounterProgress, WaitReason } from '@/Pipeline';
import { EncounterScreenFormatter } from '@/ViewData/Encounter/EncounterScreenFormatter';
import { TurnTimingResolver } from '@/ViewData/Encounter/TurnTimingResolver';
import { AnalysisStageBuilder } from '@/ViewData/Queue/AnalysisStageBuilder';
import { QueueFormatter } from '@/ViewData/Queue/QueueFormatter';
import { QueueStatusKind } from '@/ViewData/Queue/QueueStatus';
import { StageState } from '@/ViewData/Queue/StageState';
import { QueueSnapshot } from '@/State/Queue/Value/QueueSnapshot';
import { QueuedEncounterProgress } from '@/State/Queue/Value/QueuedEncounterProgress';

const localization = new Localization();
const display = new QueueFormatter(
    localization,
    new EncounterScreenFormatter(localization, new TurnTimingResolver()),
    new AnalysisStageBuilder(localization),
);

const createdAt = dayjs.utc('2026-11-04T10:30:00.000Z');
const createdAtLabel = createdAt.local().format('dddd D MMM · HH:mm');

const makeItem = (step: StepKey, cursorUnit: CursorUnit, processingOffset: number, status = QueueItemStatus.Pending): QueueItem =>
    new QueueItem({ encounterId: 'encounter-1', step, cursorUnit, processingOffset, status });

const makeQueued = (items: QueueItem[], runningStep: StepKey | null): QueuedEncounterProgress =>
    new QueuedEncounterProgress(
        new Encounter({ therapistId: 'therapist-1', uuid: 'enc-1', createdAt, totalDuration: 3_120_000 }),
        EncounterProgress.fromQueueItems(items, 3_120_000, 4),
        runningStep,
    );

const fullQueue = (): QueueItem[] => [
    makeItem(StepKey.Vad, CursorUnit.Ms, 0, QueueItemStatus.Completed),
    makeItem(StepKey.Segmenting, CursorUnit.SegmentIndex, 4, QueueItemStatus.Completed),
    makeItem(StepKey.Asr, CursorUnit.SegmentIndex, 1),
    makeItem(StepKey.SpeakerAttribution, CursorUnit.ClipIndex, 0),
];

const queueWithText = (textOffset: number, status = QueueItemStatus.Pending): QueueItem[] => [
    makeItem(StepKey.Vad, CursorUnit.Ms, 0, QueueItemStatus.Completed),
    makeItem(StepKey.Segmenting, CursorUnit.SegmentIndex, 4, QueueItemStatus.Completed),
    makeItem(StepKey.Asr, CursorUnit.SegmentIndex, textOffset, status),
    makeItem(StepKey.SpeakerAttribution, CursorUnit.ClipIndex, 0),
];

describe('QueueFormatter', () => {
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
        const waiting = display.getWaitingEncountersOf([makeQueued(queueWithText(0), null)]);

        expect(waiting).toHaveLength(1);
        expect(waiting[0].id).toBe('enc-1');
        expect(waiting[0].label).toBe(createdAtLabel);
        expect(waiting[0].detail).toBe('52 min · pending');
        expect(waiting[0].isInterrupted()).toBe(false);
    });

    it('reads a transcription stopped midway as interrupted, at the overall percent', () => {
        const queued = makeQueued(queueWithText(1), null);

        expect(display.getWaitingEncountersOf([queued])[0].interruptedPercent).toBe(queued.progress.getPercent());
    });

    it('does not read an encounter whose text is whole as interrupted', () => {
        const queued = makeQueued(queueWithText(4, QueueItemStatus.Completed), null);

        expect(display.getWaitingEncountersOf([queued])[0].isInterrupted()).toBe(false);
    });

    it('does not read an encounter without a transcription step as interrupted', () => {
        const queued = makeQueued([makeItem(StepKey.Vad, CursorUnit.Ms, 60_000)], null);

        expect(display.getWaitingEncountersOf([queued])[0].isInterrupted()).toBe(false);
    });

    describe('getStatusOf', () => {
        const running = makeQueued(fullQueue(), StepKey.Asr);
        const waiting = makeQueued(fullQueue(), null);

        it('has no status on an empty queue', () => {
            expect(display.getStatusOf(QueueSnapshot.EMPTY, true)).toBeNull();
        });

        it.each([
            [true, QueueStatusKind.ActiveOnCharge],
            [false, QueueStatusKind.ActiveOnBattery],
        ])('is active while the worker runs (charging: %s)', (isCharging, kind) => {
            const status = display.getStatusOf(new QueueSnapshot(running, []), isCharging);

            expect(status?.kind).toBe(kind);
            expect(status?.isActive()).toBe(true);
        });

        it.each(QueueFormatter.CHARGER_REASONS)('waits for the charger on %s', (reason) => {
            const status = display.getStatusOf(new QueueSnapshot(null, [waiting], reason), false);

            expect(status?.kind).toBe(QueueStatusKind.WaitingForCharge);
            expect(status?.isActive()).toBe(false);
        });

        it('reads queued once the charger is plugged, before the pass resumes', () => {
            const snapshot = new QueueSnapshot(null, [waiting], WaitReason.ChargingRequired);

            expect(display.getStatusOf(snapshot, true)?.kind).toBe(QueueStatusKind.Queued);
        });

        it.each(QueueFormatter.COOLING_REASONS)('cools down on %s', (reason) => {
            expect(display.getStatusOf(new QueueSnapshot(running, [], reason), true)?.kind).toBe(
                QueueStatusKind.CoolingDown,
            );
        });

        it('retries after a failed pass', () => {
            const snapshot = new QueueSnapshot(running, [], WaitReason.ProcessingFailed);

            expect(display.getStatusOf(snapshot, true)?.kind).toBe(QueueStatusKind.Retrying);
        });

        it('reads queued on any other wait, even with a running encounter', () => {
            const snapshot = new QueueSnapshot(running, [], WaitReason.MemoryInsufficient);

            expect(display.getStatusOf(snapshot, true)?.kind).toBe(QueueStatusKind.Queued);
        });

        it('reads queued while the worker is idle', () => {
            expect(display.getStatusOf(new QueueSnapshot(null, [waiting]), false)?.kind).toBe(QueueStatusKind.Queued);
        });
    });

    describe('getRunningTitleOf', () => {
        const running = makeQueued(fullQueue(), StepKey.Asr);
        const waiting = makeQueued(fullQueue(), null);
        const percent = running.progress.getPercent();

        it('has no tile title without a running encounter', () => {
            expect(display.getRunningTitleOf(new QueueSnapshot(null, [waiting]), false)).toBeNull();
        });

        it('reads the running percent while the pass advances on battery', () => {
            expect(display.getRunningTitleOf(new QueueSnapshot(running, []), false)).toBe(`Running · ${percent}%`);
        });

        it('reads the running percent while the pass advances on charge', () => {
            expect(display.getRunningTitleOf(new QueueSnapshot(running, []), true)).toBe(`Running · ${percent}%`);
        });

        it.each(QueueFormatter.CHARGER_REASONS)('reads paused while waiting for the charger (%s)', (reason) => {
            expect(display.getRunningTitleOf(new QueueSnapshot(running, [], reason), false)).toBe(
                `Paused · ${percent}%`,
            );
        });

        it('reads paused while the charger is plugged before the pass resumes', () => {
            const snapshot = new QueueSnapshot(running, [], WaitReason.ChargingRequired);

            expect(display.getRunningTitleOf(snapshot, true)).toBe(`Paused · ${percent}%`);
        });

        it.each(QueueFormatter.COOLING_REASONS)('reads paused while cooling down (%s)', (reason) => {
            expect(display.getRunningTitleOf(new QueueSnapshot(running, [], reason), true)).toBe(
                `Paused · ${percent}%`,
            );
        });

        it('reads paused while retrying after a failed pass', () => {
            const snapshot = new QueueSnapshot(running, [], WaitReason.ProcessingFailed);

            expect(display.getRunningTitleOf(snapshot, true)).toBe(`Paused · ${percent}%`);
        });
    });
});
