import type { AppLogger } from '@/Core/AppLogger';
import { CursorUnit } from '@/Entity/Value/CursorUnit';
import { Encounter } from '@/Entity/Encounter';
import { QueueItem } from '@/Entity/QueueItem';
import { QueueItemStatus } from '@/Entity/Value/QueueItemStatus';
import { StepKey } from '@/Entity/Value/StepKey';
import {
    ActivityStepJob,
    ActivityPhase,
    ActivityWait,
    type Clock,
    EncounterDurationEstimate,
    EncounterSummaryPlanner,
    SpeakerLineAssembler,
    PipelineActivity,
    type PipelineLifecycle,
    type StepDurationEstimator,
    WaitReason,
} from '@/Pipeline';
import type { AsrSegmentRepository } from '@/Repository/AsrSegmentRepository';
import type { EncounterRepository } from '@/Repository/EncounterRepository';
import type { QueueItemRepository } from '@/Repository/QueueItemRepository';
import { QueueState } from '@/ViewModel/Queue/QueueState';
import { RepositoryCollection } from '@/ViewModel/Queue/Value/RepositoryCollection';

const ENCOUNTER_A = 'enc-a';
const ENCOUNTER_B = 'enc-b';

const makeLogger = (): AppLogger =>
    ({ debug: jest.fn(), error: jest.fn(), info: jest.fn(), warn: jest.fn() }) as unknown as AppLogger;

const tick = async (): Promise<void> => {
    await new Promise((resolve) => setTimeout(resolve, 0));
};

describe('QueueState', () => {
    let logger: AppLogger;
    let activity: PipelineActivity;
    let processingListener: ((nbJobs: number) => void) | null;
    let encounterIds: string[];
    const queueItemRepository = {
        findEncounterIdsWithUnfinishedWork: jest.fn(async (): Promise<string[]> => encounterIds),
        findByEncounter: jest.fn(async (encounterId: string): Promise<QueueItem[]> => [
            new QueueItem({ encounterId, step: StepKey.Vad, cursorUnit: CursorUnit.Ms, processingOffset: 30_000 }),
        ]),
    };
    const encounterRepository = {
        findOne: jest.fn(
            async ({ uuid }: { uuid: string }): Promise<Encounter | null> =>
                uuid === 'enc-gone' ? null : new Encounter({ therapistId: 'therapist-1', uuid, totalDuration: 60_000 }),
        ),
        findTranscription: jest.fn(async (): Promise<null> => null),
    };
    const asrSegmentRepository = { countForEncounter: jest.fn(async (): Promise<number> => 0) };
    const buildState = (): QueueState =>
        new QueueState(
            logger,
            new RepositoryCollection(
                queueItemRepository as unknown as QueueItemRepository,
                encounterRepository as unknown as EncounterRepository,
                asrSegmentRepository as unknown as AsrSegmentRepository,
            ),
            { now: () => 0, sleep: () => new Promise<void>(() => {}) } as unknown as Clock,
            new EncounterSummaryPlanner(new SpeakerLineAssembler()),
            { estimate: jest.fn(async () => new EncounterDurationEstimate(new Map())) } as unknown as StepDurationEstimator,
            activity,
            {
                onProcessingFinished: jest.fn((listener: (nbJobs: number) => void): (() => void) => {
                    processingListener = listener;

                    return () => {};
                }),
            } as unknown as PipelineLifecycle,
        );

    const reserve = (encounterId: string, step: StepKey): void => {
        activity.setPhase(ActivityPhase.Processing);
        activity.setCurrentStepJob(new ActivityStepJob(encounterId, step, 0, 0));
    };

    beforeEach(() => {
        logger = makeLogger();
        activity = new PipelineActivity();
        processingListener = null;
        encounterIds = [ENCOUNTER_A, ENCOUNTER_B];
        queueItemRepository.findEncounterIdsWithUnfinishedWork.mockClear();
    });

    it('reads the queued encounters and their progress at construction', async () => {
        const state = buildState();
        await tick();

        const reading = state.queue$.get();
        expect(reading.running).toBeNull();
        expect(reading.waiting.map((queued) => queued.encounter.getUuid())).toEqual([ENCOUNTER_A, ENCOUNTER_B]);
        expect(reading.waiting[0].progress.getRatio()).toBe(0.5);
    });

    it('skips a queued encounter whose row is gone', async () => {
        encounterIds = ['enc-gone', ENCOUNTER_A];
        const state = buildState();
        await tick();

        expect(state.queue$.get().waiting.map((queued) => queued.encounter.getUuid())).toEqual([ENCOUNTER_A]);
    });

    it('marks the encounter of a reserved job as running', async () => {
        const state = buildState();
        await tick();

        reserve(ENCOUNTER_B, StepKey.Asr);
        await tick();

        const reading = state.queue$.get();
        expect(reading.running?.encounter.getUuid()).toBe(ENCOUNTER_B);
        expect(reading.running?.runningStep).toBe(StepKey.Asr);
        expect(reading.waiting.map((queued) => queued.encounter.getUuid())).toEqual([ENCOUNTER_A]);
    });

    it('keeps the running encounter between two jobs of the same pass', async () => {
        const state = buildState();
        reserve(ENCOUNTER_A, StepKey.Vad);
        await tick();

        activity.setCurrentStepJob(null);
        await tick();

        expect(state.queue$.get().running?.encounter.getUuid()).toBe(ENCOUNTER_A);
    });

    it('keeps the running encounter while the pass waits inside the throttle', async () => {
        const state = buildState();
        reserve(ENCOUNTER_A, StepKey.Vad);
        await tick();

        activity.setCurrentStepJob(null);
        activity.setPhase(ActivityPhase.Waiting);
        await tick();

        expect(state.queue$.get().running?.encounter.getUuid()).toBe(ENCOUNTER_A);
    });

    it('clears the running encounter once the pass stops', async () => {
        const state = buildState();
        reserve(ENCOUNTER_A, StepKey.Vad);
        await tick();

        activity.setCurrentStepJob(null);
        activity.setPhase(ActivityPhase.Idle);
        await tick();

        expect(state.queue$.get().running).toBeNull();
    });

    it('does not reread the queue when the activity republishes the same job', async () => {
        buildState();
        reserve(ENCOUNTER_A, StepKey.Vad);
        await tick();
        const nbReads = queueItemRepository.findEncounterIdsWithUnfinishedWork.mock.calls.length;

        activity.setNbProcessables(3);
        await tick();

        expect(queueItemRepository.findEncounterIdsWithUnfinishedWork.mock.calls.length).toBe(nbReads);
    });

    it('keeps the percentage high water across a reading that fell back', async () => {
        const state = buildState();
        await tick();
        expect(state.queue$.get().waiting[0].progress.getPercent()).toBe(50);

        encounterIds = [ENCOUNTER_A];
        queueItemRepository.findByEncounter.mockImplementationOnce(async (encounterId: string): Promise<QueueItem[]> => [
            new QueueItem({ encounterId, step: StepKey.Vad, cursorUnit: CursorUnit.Ms, processingOffset: 10_000 }),
        ]);
        await state.refresh();

        expect(state.queue$.get().waiting[0].progress.getPercent()).toBe(50);
    });

    it('starts the percentage over when the analysis is relaunched from scratch', async () => {
        const state = buildState();
        await tick();

        encounterIds = [ENCOUNTER_A];
        queueItemRepository.findByEncounter.mockImplementationOnce(async (encounterId: string): Promise<QueueItem[]> => [
            new QueueItem({ encounterId, step: StepKey.Vad, cursorUnit: CursorUnit.Ms, processingOffset: 0 }),
        ]);
        await state.refresh();

        expect(state.queue$.get().waiting[0].progress.getPercent()).toBe(0);
    });

    it('rereads the queue when a processing pass finishes', async () => {
        const state = buildState();
        await tick();

        encounterIds = [ENCOUNTER_B];
        processingListener?.(1);
        await tick();

        expect(state.queue$.get().waiting.map((queued) => queued.encounter.getUuid())).toEqual([ENCOUNTER_B]);
    });

    const holdOn = (reason: WaitReason): void => {
        activity.setPhase(ActivityPhase.Waiting);
        activity.setWait(new ActivityWait(reason, null, Date.now(), null));
    };

    it('publishes the wait reason as soon as the pass holds', async () => {
        const state = buildState();
        await tick();

        holdOn(WaitReason.ChargingRequired);
        await tick();

        expect(state.queue$.get().waitReason).toBe(WaitReason.ChargingRequired);
    });

    it('reads a wait already held at construction', async () => {
        holdOn(WaitReason.BatteryLow);
        const state = buildState();
        await tick();

        expect(state.queue$.get().waitReason).toBe(WaitReason.BatteryLow);
    });

    it('clears the wait reason once the pass resumes', async () => {
        const state = buildState();
        holdOn(WaitReason.ChargingRequired);
        await tick();

        activity.setPhase(ActivityPhase.Processing);
        await tick();

        expect(state.queue$.get().waitReason).toBeNull();
    });

    it('ignores the cooldown between two jobs', async () => {
        const state = buildState();
        holdOn(WaitReason.CooldownPause);
        await tick();

        expect(state.queue$.get().waitReason).toBeNull();
    });

    it('ignores a wait published before the phase turns to waiting', async () => {
        const state = buildState();
        activity.setPhase(ActivityPhase.Processing);
        activity.setWait(new ActivityWait(WaitReason.ChargingRequired, null, Date.now(), null));
        await tick();

        expect(state.queue$.get().waitReason).toBeNull();
    });

    it('runs one more read when a refresh lands during a read', async () => {
        const state = buildState();
        await tick();
        queueItemRepository.findEncounterIdsWithUnfinishedWork.mockClear();

        const first = state.refresh();
        const second = state.refresh();
        await Promise.all([first, second]);

        expect(queueItemRepository.findEncounterIdsWithUnfinishedWork).toHaveBeenCalledTimes(2);
    });

    it('logs a failed read and keeps the last reading', async () => {
        const state = buildState();
        await tick();
        queueItemRepository.findEncounterIdsWithUnfinishedWork.mockRejectedValueOnce(new Error('database closed'));

        await state.refresh();

        expect(logger.error).toHaveBeenCalledWith('[QueueState] queue read failed', { message: 'database closed' });
        expect(state.queue$.get().waiting).toHaveLength(2);
    });
});
