import dayjs from 'dayjs';
import { CursorUnit } from '@/Entity/Value/CursorUnit';
import { Encounter } from '@/Entity/Encounter';
import { QueueItem } from '@/Entity/QueueItem';
import { QueueItemStatus } from '@/Entity/Value/QueueItemStatus';
import { StepKey } from '@/Entity/Value/StepKey';
import { Localization } from '@/Localization';
import { EncounterProgress, EncounterProgressInput, EncounterReadiness, WaitReason } from '@/Pipeline';
import { EncounterHeadingFormatter } from '@/ViewModel/Wording/EncounterHeadingFormatter';
import { AnalysisStageBuilder } from '@/ViewModel/Queue/AnalysisStageBuilder';
import { QueueFormatter } from '@/ViewModel/Queue/QueueFormatter';
import { QueueStatusKind } from '@/ViewModel/Queue/Value/QueueBannerView';
import { AnalysisStageStatus } from '@/ViewModel/Queue/Value/AnalysisStageStatus';
import { QueueContent } from '@/ViewModel/Queue/Value/QueueContent';
import { QueuedEncounterProgress } from '@/ViewModel/Queue/Value/QueuedEncounterProgress';

const localization = new Localization();
const display = new QueueFormatter(
    localization,
    new EncounterHeadingFormatter(localization),
    new AnalysisStageBuilder(localization),
);

const createdAt = dayjs.utc('2026-11-04T10:30:00.000Z');
const createdAtLabel = createdAt.local().format('dddd D MMM · HH:mm');

const makeItem = (step: StepKey, cursorUnit: CursorUnit, processingOffset: number, status = QueueItemStatus.Pending): QueueItem =>
    new QueueItem({ encounterId: 'encounter-1', step, cursorUnit, processingOffset, status });

const makeQueued = (items: QueueItem[], runningStep: StepKey | null): QueuedEncounterProgress =>
    new QueuedEncounterProgress(
        new Encounter({ therapistId: 'therapist-1', uuid: 'enc-1', createdAt, totalDuration: 3_120_000 }),
        EncounterProgress.fromQueueItems(items, new EncounterProgressInput(3_120_000, 4)),
        runningStep,
        EncounterReadiness.fromQueueItems(items),
    );

const fullQueue = (): QueueItem[] => [
    makeItem(StepKey.Vad, CursorUnit.Ms, 0, QueueItemStatus.Completed),
    makeItem(StepKey.AsrSegmentPlanning, CursorUnit.SegmentIndex, 4, QueueItemStatus.Completed),
    makeItem(StepKey.Asr, CursorUnit.SegmentIndex, 1),
    makeItem(StepKey.SpeakerAttribution, CursorUnit.ClipIndex, 0),
];

const queueWithText = (textOffset: number, status = QueueItemStatus.Pending): QueueItem[] => [
    makeItem(StepKey.Vad, CursorUnit.Ms, 0, QueueItemStatus.Completed),
    makeItem(StepKey.AsrSegmentPlanning, CursorUnit.SegmentIndex, 4, QueueItemStatus.Completed),
    makeItem(StepKey.Asr, CursorUnit.SegmentIndex, textOffset, status),
    makeItem(StepKey.SpeakerAttribution, CursorUnit.ClipIndex, 0),
];

describe('QueueFormatter', () => {
    it('details the running encounter with the stage of its running step', () => {
        expect(display.getRunningDetail(makeQueued(fullQueue(), StepKey.Asr))).toBe('Text');
    });

    it('folds the segment plan into the voice stage', () => {
        expect(display.getRunningDetail(makeQueued(fullQueue(), StepKey.AsrSegmentPlanning))).toBe('Voice');
    });

    it('names the speaker stage', () => {
        expect(display.getRunningDetail(makeQueued(fullQueue(), StepKey.SpeakerAttribution))).toBe('Speakers');
    });

    it('details nothing for an encounter the worker is not on', () => {
        expect(display.getRunningDetail(makeQueued(fullQueue(), null))).toBe('');
    });

    it('builds the running encounter with done, running and todo stages', () => {
        const running = display.getRunningEncounter(makeQueued(fullQueue(), StepKey.Asr), false);

        expect(running.label).toBe(createdAtLabel);
        expect(running.duration).toBe('52 min');
        expect(running.stages.map((stage) => stage.state)).toEqual([AnalysisStageStatus.Done, AnalysisStageStatus.Running, AnalysisStageStatus.Todo]);
        expect(running.runningProgress).toBe(0.25);
    });

    it('details the running encounter with its running stage and percent', () => {
        const running = display.getRunningEncounter(makeQueued(fullQueue(), StepKey.Asr), false);

        expect(running.detail).toBe(
            localization.getLL().queue.runningDetail({
                stage: 'Text',
                percent: Math.round(running.runningProgress * 100),
            }),
        );
    });

    it('details the retry wait while the pass waits inside a backoff', () => {
        expect(display.getRunningEncounter(makeQueued(fullQueue(), StepKey.Asr), true).detail).toBe(
            localization.getLL().queue.retryWait(),
        );
    });

    it('details the resume wording when the worker is not on a stage', () => {
        expect(display.getRunningEncounter(makeQueued(fullQueue(), null), false).detail).toBe(
            localization.getLL().queue.resumes(),
        );
    });

    it('skips the stages the encounter never queued', () => {
        const running = display.getRunningEncounter(
            makeQueued([makeItem(StepKey.Vad, CursorUnit.Ms, 0)], StepKey.Vad),
            false,
        );

        expect(running.stages.map((stage) => stage.title)).toEqual(['Voice']);
    });

    it('reads no running progress for an encounter the worker is not on', () => {
        expect(display.getRunningEncounter(makeQueued(fullQueue(), null), false).runningProgress).toBe(0);
    });

    it('lists the waiting encounters by date, duration and pending state', () => {
        const waiting = display.getWaitingEncounters([makeQueued(queueWithText(0), null)]);

        expect(waiting).toHaveLength(1);
        expect(waiting[0].id).toBe('enc-1');
        expect(waiting[0].label).toBe(createdAtLabel);
        expect(waiting[0].detail).toBe('52 min · pending');
        expect(waiting[0].isInterrupted()).toBe(false);
        expect(waiting[0].isReadable).toBe(false);
    });

    it('reads a readable waiting encounter as readable with what remains', () => {
        const items = [
            ...queueWithText(4, QueueItemStatus.Completed),
            makeItem(StepKey.SpeakerAttribution, CursorUnit.ClipIndex, 0, QueueItemStatus.Completed),
            makeItem(StepKey.Prosody, CursorUnit.TurnIndex, 0),
        ];
        const waiting = display.getWaitingEncounters([makeQueued(items, null)]);

        expect(waiting[0].isReadable).toBe(true);
        expect(waiting[0].detail).toBe('52 min · readable, voice remains');
    });

    it('reads a readable waiting encounter whose summary is queued as readable with the summary remaining', () => {
        const items = [
            ...queueWithText(4, QueueItemStatus.Completed),
            makeItem(StepKey.SpeakerAttribution, CursorUnit.ClipIndex, 0, QueueItemStatus.Completed),
            makeItem(StepKey.Prosody, CursorUnit.TurnIndex, 0, QueueItemStatus.Completed),
            makeItem(StepKey.EncounterSummary, CursorUnit.BlockIndex, 0),
        ];
        const waiting = display.getWaitingEncounters([makeQueued(items, null)]);

        expect(waiting[0].detail).toBe('52 min · readable, summary remains');
    });

    it('reads a readable waiting encounter whose voice is measured as readable only', () => {
        const items = [
            ...queueWithText(4, QueueItemStatus.Completed),
            makeItem(StepKey.SpeakerAttribution, CursorUnit.ClipIndex, 0, QueueItemStatus.Completed),
            makeItem(StepKey.Prosody, CursorUnit.TurnIndex, 0, QueueItemStatus.Completed),
        ];
        const waiting = display.getWaitingEncounters([makeQueued(items, null)]);

        expect(waiting[0].detail).toBe('52 min · readable');
    });

    it('reads the running encounter as readable with what remains', () => {
        const items = [
            ...queueWithText(4, QueueItemStatus.Completed),
            makeItem(StepKey.SpeakerAttribution, CursorUnit.ClipIndex, 0, QueueItemStatus.Completed),
            makeItem(StepKey.Prosody, CursorUnit.TurnIndex, 0),
        ];
        const running = display.getRunningEncounter(makeQueued(items, StepKey.Prosody), false);

        expect(running.isReadable).toBe(true);
        expect(running.remainingLabel).toBe('voice remains');
    });

    it('reads no remaining label once the voice is measured and nothing is queued', () => {
        const items = [
            ...queueWithText(4, QueueItemStatus.Completed),
            makeItem(StepKey.SpeakerAttribution, CursorUnit.ClipIndex, 0, QueueItemStatus.Completed),
            makeItem(StepKey.Prosody, CursorUnit.TurnIndex, 0, QueueItemStatus.Completed),
        ];
        const running = display.getRunningEncounter(makeQueued(items, null), false);

        expect(running.remainingLabel).toBeNull();
    });

    it('reads a transcription stopped midway as interrupted, at the overall percent', () => {
        const queued = makeQueued(queueWithText(1), null);

        expect(display.getWaitingEncounters([queued])[0].interruptedPercent).toBe(queued.progress.getPercent());
    });

    it('does not read an encounter whose text is whole as interrupted', () => {
        const queued = makeQueued(queueWithText(4, QueueItemStatus.Completed), null);

        expect(display.getWaitingEncounters([queued])[0].isInterrupted()).toBe(false);
    });

    it('does not read an encounter without a transcription step as interrupted', () => {
        const queued = makeQueued([makeItem(StepKey.Vad, CursorUnit.Ms, 60_000)], null);

        expect(display.getWaitingEncounters([queued])[0].isInterrupted()).toBe(false);
    });

    describe('getStatus', () => {
        const running = makeQueued(fullQueue(), StepKey.Asr);
        const waiting = makeQueued(fullQueue(), null);

        it('has no status on an empty queue', () => {
            expect(display.getStatus(QueueContent.EMPTY, true)).toBeNull();
        });

        it.each([
            [true, QueueStatusKind.ActiveOnCharge],
            [false, QueueStatusKind.ActiveOnBattery],
        ])('is active while the worker runs (charging: %s)', (isCharging, kind) => {
            const status = display.getStatus(new QueueContent(running, []), isCharging);

            expect(status?.kind).toBe(kind);
            expect(status?.isActive()).toBe(true);
        });

        it.each(QueueFormatter.CHARGER_REASONS)('waits for the charger on %s', (reason) => {
            const status = display.getStatus(new QueueContent(null, [waiting], reason), false);

            expect(status?.kind).toBe(QueueStatusKind.WaitingForCharge);
            expect(status?.isActive()).toBe(false);
        });

        it('reads queued once the charger is plugged, before the pass resumes', () => {
            const reading = new QueueContent(null, [waiting], WaitReason.ChargingRequired);

            expect(display.getStatus(reading, true)?.kind).toBe(QueueStatusKind.Queued);
        });

        it.each(QueueFormatter.COOLING_REASONS)('cools down on %s', (reason) => {
            expect(display.getStatus(new QueueContent(running, [], reason), true)?.kind).toBe(
                QueueStatusKind.CoolingDown,
            );
        });

        it('retries after a failed pass', () => {
            const reading = new QueueContent(running, [], WaitReason.ProcessingFailed);

            expect(display.getStatus(reading, true)?.kind).toBe(QueueStatusKind.Retrying);
        });

        it('reads queued on any other wait, even with a running encounter', () => {
            const reading = new QueueContent(running, [], WaitReason.MemoryInsufficient);

            expect(display.getStatus(reading, true)?.kind).toBe(QueueStatusKind.Queued);
        });

        it('reads queued while the worker is idle', () => {
            expect(display.getStatus(new QueueContent(null, [waiting]), false)?.kind).toBe(QueueStatusKind.Queued);
        });
    });

    describe('getRunningTitle', () => {
        const running = makeQueued(fullQueue(), StepKey.Asr);
        const waiting = makeQueued(fullQueue(), null);
        const percent = running.progress.getPercent();

        it('has no tile title without a running encounter', () => {
            expect(display.getRunningTitle(new QueueContent(null, [waiting]), false)).toBeNull();
        });

        it('reads the running percent while the pass advances on battery', () => {
            expect(display.getRunningTitle(new QueueContent(running, []), false)).toBe(`Running · ${percent}%`);
        });

        it('reads the running percent while the pass advances on charge', () => {
            expect(display.getRunningTitle(new QueueContent(running, []), true)).toBe(`Running · ${percent}%`);
        });

        it.each(QueueFormatter.CHARGER_REASONS)('reads paused while waiting for the charger (%s)', (reason) => {
            expect(display.getRunningTitle(new QueueContent(running, [], reason), false)).toBe(
                `Paused · ${percent}%`,
            );
        });

        it('reads paused while the charger is plugged before the pass resumes', () => {
            const reading = new QueueContent(running, [], WaitReason.ChargingRequired);

            expect(display.getRunningTitle(reading, true)).toBe(`Paused · ${percent}%`);
        });

        it.each(QueueFormatter.COOLING_REASONS)('reads paused while cooling down (%s)', (reason) => {
            expect(display.getRunningTitle(new QueueContent(running, [], reason), true)).toBe(
                `Paused · ${percent}%`,
            );
        });

        it('reads paused while retrying after a failed pass', () => {
            const reading = new QueueContent(running, [], WaitReason.ProcessingFailed);

            expect(display.getRunningTitle(reading, true)).toBe(`Paused · ${percent}%`);
        });
    });
});
