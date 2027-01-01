jest.mock('expo-network', () => ({
    getNetworkStateAsync: jest.fn(async () => ({ isConnected: true, type: 'wifi' })),
    addNetworkStateListener: jest.fn(() => ({ remove: jest.fn() })),
}));

jest.mock('expo-intent-launcher', () => ({
    startActivityAsync: jest.fn(async () => undefined),
    ActivityAction: { VIEW: 'android.intent.action.VIEW' },
}));

import type { AppLogger } from '@/Core/AppLogger';
import { EncounterAcousticQuality } from '@/Entity/EncounterAcousticQuality';
import type { Encounter } from '@/Entity/Encounter';
import { QueueItem } from '@/Entity/QueueItem';
import { QueueItemStatus } from '@/Entity/Value/QueueItemStatus';
import { StepKey } from '@/Entity/Value/StepKey';
import { StepRunException } from '@/DevConsole/Exception/StepRunException';
import { StepByStepRunner } from '@/DevConsole/StepRun/StepByStepRunner';
import { StepSummarizer } from '@/DevConsole/StepRun/StepSummarizer';
import type { E2eScenarioState } from '@/DevConsole/State/E2eScenarioState';
import type { PipelineLifecycle, PipelineWorker, ProsodyMeasureKind } from '@/Pipeline';
import type { EncounterProsodyMeasurementLoader } from '@/Pipeline/Prosody/Reading/EncounterProsodyMeasurementLoader';
import type { EncounterAcousticQualityRepository } from '@/Repository/EncounterAcousticQualityRepository';
import type { EncounterRepository } from '@/Repository/EncounterRepository';
import type { AsrSegmentRepository } from '@/Repository/AsrSegmentRepository';
import type { QueueItemRepository } from '@/Repository/QueueItemRepository';
import type { SpokenPhraseRepository } from '@/Repository/SpokenPhraseRepository';

const logger = { debug: jest.fn(), error: jest.fn(), info: jest.fn(), warn: jest.fn() } as unknown as AppLogger;

const encounterOf = (uuid: string): Encounter => ({ getUuid: () => uuid }) as unknown as Encounter;

const makeItem = (encounterId: string, step: StepKey, status: QueueItemStatus = QueueItemStatus.Pending): QueueItem =>
    new QueueItem({ encounterId, step, status, cursorUnit: 'ms' as never });

interface Harness {
    runner: StepByStepRunner;
    lifecycle: { stop: jest.Mock; start: jest.Mock };
    worker: { resume: jest.Mock; processPending: jest.Mock };
    queueItemRepository: {
        listAll: jest.Mock;
        findByEncounterAndStep: jest.Mock;
        persist: jest.Mock;
    };
    ranJobs: () => number;
}

const makeHarness = (items: QueueItem[], options: { isScenarioRunning?: boolean; isWorkerFailing?: boolean } = {}): Harness => {
    let ranJobs = 0;
    const lifecycle = { stop: jest.fn(async () => undefined), start: jest.fn() };
    const queueItemRepository = {
        listAll: jest.fn(async () => [...items]),
        findByEncounterAndStep: jest.fn(
            async (encounterId: string, step: StepKey) =>
                items.find((item) => item.getEncounterId() === encounterId && item.getStep() === step) ?? null,
        ),
        persist: jest.fn(async (item: QueueItem) => item),
    };
    const worker = {
        resume: jest.fn(),
        processPending: jest.fn(async () => {
            if (options.isWorkerFailing === true) {
                throw new Error('worker boom');
            }
            // Mimics the real loop: run every processable item until none is left.
            for (;;) {
                const ready = items.find((item) => item.isProcessable);
                if (ready === undefined) {
                    break;
                }
                ranJobs += 1;
                ready.checkpoint(ready.getProcessingOffset() + 1, 'test', true);
            }

            return ranJobs;
        }),
    };
    const measureValues = new Map<ProsodyMeasureKind, number>([
        ['articulationRate' as ProsodyMeasureKind, 2.99],
        ['pauseRatio' as ProsodyMeasureKind, 1.39],
        ['medianPauseDuration' as ProsodyMeasureKind, 0.256],
        ['pitchRangeSemitones' as ProsodyMeasureKind, 21.59],
        ['medianPitch' as ProsodyMeasureKind, 130.5],
        ['responseDelay' as ProsodyMeasureKind, 0.064],
    ]);
    const prosodyMeasurementLoader = {
        load: jest.fn(async () => ({
            rejected: [{ kind: 'pitch', value: 999, durationMs: 0 }],
            turnCoverage: { nbExcludedTurns: 4 },
            getValue: (kind: ProsodyMeasureKind) => measureValues.get(kind) ?? null,
        })),
    };
    const summarizer = new StepSummarizer(
        {
            findTranscription: jest.fn(async () => ({
                getSpeechTurns: () => [
                    { speakerLabel: 'patient', text: 'Bonjour le monde entier' },
                    { speakerLabel: 'therapist', text: 'Bonjour' },
                    { speakerLabel: 'unattributed', text: '…' },
                ],
            })),
            findEncounterSummary: jest.fn(async () => ({
                isSummarized: () => true,
                getBlocks: () => [{}, {}],
                getText: () => 'Résumé de la séance.',
            })),
        } as unknown as EncounterRepository,
        {
            findByEncounter: jest.fn(async () => [
                { getStartMs: () => 0, getEndMs: () => 1200 },
                { getStartMs: () => 2000, getEndMs: () => 3200 },
            ]),
        } as unknown as SpokenPhraseRepository,
        { findByEncounter: jest.fn(async () => [{}, {}, {}]) } as unknown as AsrSegmentRepository,
        {
            findByEncounter: jest.fn(
                async () =>
                    new EncounterAcousticQuality({
                        encounterId: 'enc-1',
                        signalToNoiseDb: 31.16,
                        speechLevelDbfs: -42.27,
                        noiseFloorDbfs: -73.43,
                        deviceModel: 'Pixel 10a',
                        voiceActivityIntervals: [
                            [0, 1000],
                            [2000, 3500],
                        ],
                    }),
            ),
        } as unknown as EncounterAcousticQualityRepository,
        prosodyMeasurementLoader as unknown as EncounterProsodyMeasurementLoader,
    );
    const runner = new StepByStepRunner(
        lifecycle as unknown as PipelineLifecycle,
        worker as unknown as PipelineWorker,
        queueItemRepository as unknown as QueueItemRepository,
        { isRunning: () => options.isScenarioRunning ?? false } as unknown as E2eScenarioState,
        summarizer,
        logger,
    );

    return { runner, lifecycle, worker, queueItemRepository, ranJobs: () => ranJobs };
};

describe('StepByStepRunner', () => {
    it('runs only the targeted step and never chains into the next one', async () => {
        const vadItem = makeItem('enc-1', StepKey.Vad);
        const asrItem = makeItem('enc-1', StepKey.Asr);
        const otherItem = makeItem('enc-2', StepKey.Vad);
        const harness = makeHarness([vadItem, asrItem, otherItem]);

        const result = await harness.runner.runStep(encounterOf('enc-1'), StepKey.Vad);

        expect(result.summary).toContain('2 phrase(s)');
        expect(harness.ranJobs()).toBe(1);
        expect(vadItem.getStatus()).toBe(QueueItemStatus.Completed);
        expect(asrItem.getStatus()).toBe(QueueItemStatus.Pending);
        expect(otherItem.getStatus()).toBe(QueueItemStatus.Pending);
        expect(harness.lifecycle.stop).toHaveBeenCalledTimes(1);
        // stop() sets the worker's one-way stop flag: the runner must lift it
        // before the pass, or processPending runs zero jobs.
        expect(harness.worker.resume).toHaveBeenCalledTimes(1);
        expect(harness.worker.resume.mock.invocationCallOrder[0]).toBeLessThan(
            harness.worker.processPending.mock.invocationCallOrder[0] ?? -1,
        );
    });

    it('refuses a second concurrent manual run instead of driving a parallel worker pass', async () => {
        const vadItem = makeItem('enc-1', StepKey.Vad);
        const harness = makeHarness([vadItem]);
        let releasePass: () => void = () => undefined;
        const passGate = new Promise<void>((resolve) => {
            releasePass = resolve;
        });
        harness.worker.processPending.mockImplementationOnce(async () => {
            await passGate;

            return 1;
        });

        const firstRun = harness.runner.runStep(encounterOf('enc-1'), StepKey.Vad);
        await expect(harness.runner.runStep(encounterOf('enc-1'), StepKey.Vad)).rejects.toThrow('already running');

        expect(harness.lifecycle.stop).toHaveBeenCalledTimes(1);
        releasePass();
        const result = await firstRun;
        expect(result.summary).toContain('2 phrase(s)');
    });

    it('restores the parked statuses in finally even when the step fails', async () => {
        const vadItem = makeItem('enc-1', StepKey.Vad);
        const asrItem = makeItem('enc-1', StepKey.Asr);
        const otherItem = makeItem('enc-2', StepKey.Vad, QueueItemStatus.Failed);
        const harness = makeHarness([vadItem, asrItem, otherItem], { isWorkerFailing: true });

        await expect(harness.runner.runStep(encounterOf('enc-1'), StepKey.Vad)).rejects.toThrow('worker boom');

        expect(asrItem.getStatus()).toBe(QueueItemStatus.Pending);
        expect(otherItem.getStatus()).toBe(QueueItemStatus.Failed);
        expect(harness.queueItemRepository.persist).toHaveBeenCalledTimes(4);
    });

    it('refuses while a scenario is running, without stopping the lifecycle', async () => {
        const vadItem = makeItem('enc-1', StepKey.Vad);
        const harness = makeHarness([vadItem], { isScenarioRunning: true });

        await expect(harness.runner.runStep(encounterOf('enc-1'), StepKey.Vad)).rejects.toBeInstanceOf(StepRunException);
        expect(harness.lifecycle.stop).not.toHaveBeenCalled();
        expect(harness.queueItemRepository.persist).not.toHaveBeenCalled();
    });

    it('refuses a step whose item is already completed', async () => {
        const vadItem = makeItem('enc-1', StepKey.Vad, QueueItemStatus.Completed);
        const harness = makeHarness([vadItem]);

        await expect(harness.runner.runStep(encounterOf('enc-1'), StepKey.Vad)).rejects.toThrow('already completed');
        expect(harness.worker.processPending).not.toHaveBeenCalled();
        expect(harness.worker.resume).not.toHaveBeenCalled();
    });

    it('summarizes the prosody measures, SNR and trace count after the prosody step', async () => {
        const prosodyItem = makeItem('enc-1', StepKey.Prosody);
        const summaryItem = makeItem('enc-1', StepKey.EncounterSummary);
        const harness = makeHarness([prosodyItem, summaryItem]);

        const result = await harness.runner.runStep(encounterOf('enc-1'), StepKey.Prosody);

        expect(result.summary).toContain('articulationRate: 2.99 syll/s');
        expect(result.summary).toContain('medianPitch: 130.5 Hz');
        expect(result.summary).toContain('snrDb: 31.16 dB');
        expect(result.summary).toContain('deviceModel: Pixel 10a');
        expect(result.summary).toContain('voiceActivityIntervals: 2');
        expect(result.summary).toContain('rejectedMeasures: 1');
        expect(result.summary).toContain('nbExcludedTurns: 4');
        expect(summaryItem.getStatus()).toBe(QueueItemStatus.Pending);
    });

    it('summarizes the speaker distribution after the attribution step', async () => {
        const attributionItem = makeItem('enc-1', StepKey.SpeakerAttribution);
        const harness = makeHarness([attributionItem]);

        const result = await harness.runner.runStep(encounterOf('enc-1'), StepKey.SpeakerAttribution);

        expect(result.summary).toBe('patient 1 · therapist 1 · unknown 1');
    });
});
