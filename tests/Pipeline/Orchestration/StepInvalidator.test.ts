/**
 * StepInvalidator tests: the invalidation walk (the changed step + declared
 * descendants, nothing else) and the startup invalidation - a shipped model
 * version older than its step's current one replays, a legacy stamp never
 * auto-invalidates, and a second pass invalidates nothing. A step that reads
 * the recording keeps its replaced result while the audio is gone or unreadable.
 */

jest.mock('expo-file-system', () => {
    const actual = jest.requireActual('expo-file-system') as Record<string, unknown>;
    const state = { existing: new Set<string>(), throwing: new Set<string>() };

    class MockFile {
        public readonly uri: string;

        public constructor(uri: string) {
            this.uri = uri;
        }

        public get exists(): boolean {
            if (state.throwing.has(this.uri)) {
                throw new Error('unreadable');
            }

            return state.existing.has(this.uri);
        }
    }

    return { ...actual, File: MockFile, __mockFileState: state };
});

import * as FileSystem from 'expo-file-system';
import type { AppLogger } from '@/Core/AppLogger';
import { ENTITY_CLASSES } from '@/Entity';
import { CursorUnit } from '@/Entity/Value/CursorUnit';
import { Encounter } from '@/Entity/Encounter';
import { StepKey } from '@/Entity/Value/StepKey';
import { QueueItem } from '@/Entity/QueueItem';
import { QueueItemStatus } from '@/Entity/Value/QueueItemStatus';
import { Therapist } from '@/Entity/Therapist';
import { StepInvalidator } from '@/Pipeline/Orchestration/StepInvalidator';
import { StepGraph } from '@/Pipeline/Orchestration/StepGraph';
import { ProcessingProfile } from '@/Pipeline/Orchestration/Value/ProcessingProfile';
import { StepQueue } from '@/Pipeline/Orchestration/StepQueue';
import { EncryptedAudioPresence } from '@/Pipeline/Recording/EncryptedAudioPresence';
import type { EncounterRepository } from '@/Repository/EncounterRepository';
import type { QueueItemRepository } from '@/Repository/QueueItemRepository';
import type { TherapistRepository } from '@/Repository/TherapistRepository';
import type { MikroORM } from '@mikro-orm/sql';
import { createTestOrm } from '../../helpers/mikroOrm';
import { FakeStep } from '../Step/StepTestHarness';

const mockFileState = (FileSystem as unknown as {
    __mockFileState: { existing: Set<string>; throwing: Set<string> };
}).__mockFileState;

const makeLogger = (): AppLogger =>
    ({ debug: jest.fn(), error: jest.fn(), info: jest.fn(), warn: jest.fn() }) as unknown as AppLogger;

describe('StepInvalidator', () => {
    let orm: InstanceType<typeof MikroORM>;
    let encounter: Encounter;
    let queueItemRepository: QueueItemRepository;
    let encounterRepository: EncounterRepository;
    let therapistRepository: TherapistRepository;
    let logger: AppLogger;

    const makeInvalidator = (steps: readonly FakeStep[]): StepInvalidator => {
        const graph = new StepGraph(steps);

        return new StepInvalidator(
            graph,
            queueItemRepository,
            encounterRepository,
            new EncryptedAudioPresence(logger, graph),
            logger,
        );
    };

    const makeQueue = (steps: readonly FakeStep[]): StepQueue =>
        new StepQueue(new StepGraph(steps), queueItemRepository, encounterRepository, therapistRepository, ProcessingProfile.default());

    const fourStepQueue = (): FakeStep[] => [
        new FakeStep(StepKey.Vad, [], CursorUnit.Ms),
        new FakeStep(StepKey.AsrSegmentPlanning, [StepKey.Vad], CursorUnit.SegmentIndex),
        new FakeStep(StepKey.Asr, [StepKey.AsrSegmentPlanning], CursorUnit.SegmentIndex),
        new FakeStep(StepKey.Prosody, [], CursorUnit.Ms),
    ];

    const itemOf = async (step: StepKey): Promise<QueueItem> => {
        const item = await queueItemRepository.findByEncounterAndStep(encounter.getUuid(), step);
        if (item == null) {
            throw new Error(`missing queue item for step ${step}`);
        }

        return item;
    };

    const rewind = async (items: readonly QueueItem[]): Promise<void> => {
        for (const [index, item] of items.entries()) {
            item.setStatus(index % 2 === 0 ? QueueItemStatus.Completed : QueueItemStatus.Running);
            item.setProcessingOffset(index + 1);
            item.setNbRetries(index);
            item.setErrorMessage(index % 2 === 0 ? '' : 'stale failure');
            item.setModelVersion('fake@0');
        }
        await orm.em.flush();
    };

    beforeEach(async () => {
        mockFileState.existing.clear();
        mockFileState.throwing.clear();
        logger = makeLogger();
        orm = await createTestOrm(ENTITY_CLASSES);
        const em = orm.em;
        const therapist = new Therapist({});
        await em.persist(therapist);
        encounter = new Encounter({ encryptedAudioPaths: ['/audio/session.dat'], therapistId: therapist.uuid });
        await em.persist(encounter);
        await em.flush();

        queueItemRepository = em.getRepository(QueueItem) as unknown as QueueItemRepository;
        encounterRepository = em.getRepository(Encounter) as unknown as EncounterRepository;
        therapistRepository = em.getRepository(Therapist) as unknown as TherapistRepository;
    });

    afterEach(async () => {
        await orm.close(true);
    });

    describe('invalidateStep', () => {
        it('resets the changed step and every declared descendant, and nothing else', async () => {
            const steps = fourStepQueue();
            const [vad, plan, asr, prosody] = steps;
            await makeQueue(steps).ensureQueueForEncounter(encounter);
            const vadItem = await itemOf(StepKey.Vad);
            const planItem = await itemOf(StepKey.AsrSegmentPlanning);
            const asrItem = await itemOf(StepKey.Asr);
            const prosodyItem = await itemOf(StepKey.Prosody);
            await rewind([vadItem, planItem, asrItem, prosodyItem]);

            await makeInvalidator(steps).invalidateStep(encounter.getUuid(), StepKey.Vad);

            // the whole vad branch is cleared and rewound, in declared order
            for (const runner of [vad, plan, asr]) {
                expect(runner.nbClearCalls).toBe(1);
            }
            expect(prosody.nbClearCalls).toBe(0);
            for (const item of [vadItem, planItem, asrItem]) {
                expect(item.getStatus()).toBe(QueueItemStatus.Pending);
                expect(item.getProcessingOffset()).toBe(0);
                expect(item.getNbRetries()).toBe(0);
                expect(item.getErrorMessage()).toBe('');
                expect(item.getModelVersion()).toBe('');
            }
            // the independent head is untouched
            expect(prosodyItem.getStatus()).toBe(QueueItemStatus.Running);
            expect(prosodyItem.getProcessingOffset()).toBe(4);
            expect(prosodyItem.getNbRetries()).toBe(3);
            expect(prosodyItem.getErrorMessage()).toBe('stale failure');
            expect(prosodyItem.getModelVersion()).toBe('fake@0');
        });

        it('keeps the produced upstream output when invalidating asr', async () => {
            const steps = fourStepQueue();
            const [, , , prosody] = steps;
            await makeQueue(steps).ensureQueueForEncounter(encounter);
            const vadItem = await itemOf(StepKey.Vad);
            const planItem = await itemOf(StepKey.AsrSegmentPlanning);
            const asrItem = await itemOf(StepKey.Asr);
            const prosodyItem = await itemOf(StepKey.Prosody);
            await rewind([vadItem, planItem, asrItem, prosodyItem]);

            await makeInvalidator(steps).invalidateStep(encounter.getUuid(), StepKey.Asr);

            expect(asrItem.getStatus()).toBe(QueueItemStatus.Pending);
            expect(asrItem.getProcessingOffset()).toBe(0);
            expect(prosody.nbClearCalls).toBe(0);
            expect(prosodyItem.getProcessingOffset()).toBe(4);
        });

        it('rewinds the upstream steps that produced nothing when invalidating asr', async () => {
            const steps = fourStepQueue();
            const [vad, plan, asr, prosody] = steps;
            await makeQueue(steps).ensureQueueForEncounter(encounter);
            const vadItem = await itemOf(StepKey.Vad);
            const planItem = await itemOf(StepKey.AsrSegmentPlanning);
            const asrItem = await itemOf(StepKey.Asr);
            const prosodyItem = await itemOf(StepKey.Prosody);
            await rewind([vadItem, planItem, asrItem, prosodyItem]);

            await makeInvalidator(steps).invalidateStep(encounter.getUuid(), StepKey.Asr);

            // the chain produced nothing: the whole vad branch is rebuilt
            for (const runner of [vad, plan, asr]) {
                expect(runner.nbClearCalls).toBe(1);
            }
            for (const item of [vadItem, planItem, asrItem]) {
                expect(item.getStatus()).toBe(QueueItemStatus.Pending);
                expect(item.getProcessingOffset()).toBe(0);
            }
            // the independent head is untouched
            expect(prosody.nbClearCalls).toBe(0);
            expect(prosodyItem.getProcessingOffset()).toBe(4);
        });
    });

    describe('invalidateOutdatedSteps', () => {
        it('replays a step and its descendants whose shipped model version changed', async () => {
            const steps = fourStepQueue();
            const [vad, plan, asr, prosody] = steps;
            // the pipeline shipped vad@fake@0, the step now carries fake@1
            vad.supersededVersions = ['fake@0'];
            const invalidator = makeInvalidator(steps);
            await makeQueue(steps).ensureQueueForEncounter(encounter);
            const vadItem = await itemOf(StepKey.Vad);
            const planItem = await itemOf(StepKey.AsrSegmentPlanning);
            const asrItem = await itemOf(StepKey.Asr);
            const prosodyItem = await itemOf(StepKey.Prosody);
            await rewind([vadItem, planItem, asrItem, prosodyItem]);

            await invalidator.invalidateOutdatedSteps();

            // the vad branch replays, the independent head keeps its output
            for (const runner of [vad, plan, asr]) {
                expect(runner.nbClearCalls).toBe(1);
            }
            for (const item of [vadItem, planItem, asrItem]) {
                expect(item.getStatus()).toBe(QueueItemStatus.Pending);
                expect(item.getProcessingOffset()).toBe(0);
                expect(item.getModelVersion()).toBe('');
            }
            expect(prosody.nbClearCalls).toBe(0);
            expect(prosodyItem.getModelVersion()).toBe('fake@0');
        });

        it('never auto-invalidates a legacy stamp (pre-pipeline transcript)', async () => {
            const steps = fourStepQueue();
            const [vad, plan, asr, prosody] = steps;
            // vad@fake@0 was shipped by the pipeline, the items carry a legacy stamp
            vad.supersededVersions = ['fake@0'];
            const invalidator = makeInvalidator(steps);
            await makeQueue(steps).ensureQueueForEncounter(encounter);
            const vadItem = await itemOf(StepKey.Vad);
            const planItem = await itemOf(StepKey.AsrSegmentPlanning);
            const asrItem = await itemOf(StepKey.Asr);
            const prosodyItem = await itemOf(StepKey.Prosody);
            for (const item of [vadItem, planItem, asrItem, prosodyItem]) {
                item.setStatus(QueueItemStatus.Completed);
                item.setProcessingOffset(2);
                item.setModelVersion('unknown@unknown');
            }
            await orm.em.flush();

            await invalidator.invalidateOutdatedSteps();

            // the first boot never re-transcribes the old sessions
            for (const runner of [vad, plan, asr, prosody]) {
                expect(runner.nbClearCalls).toBe(0);
            }
            expect(vadItem.getModelVersion()).toBe('unknown@unknown');
            expect(vadItem.getProcessingOffset()).toBe(2);
        });

        it('invalidates nothing on a second pass', async () => {
            const steps = fourStepQueue();
            const [vad, plan, asr] = steps;
            vad.supersededVersions = ['fake@0'];
            const invalidator = makeInvalidator(steps);
            await makeQueue(steps).ensureQueueForEncounter(encounter);
            await rewind([
                await itemOf(StepKey.Vad),
                await itemOf(StepKey.AsrSegmentPlanning),
                await itemOf(StepKey.Asr),
                await itemOf(StepKey.Prosody),
            ]);

            await invalidator.invalidateOutdatedSteps();
            const nbClearsAfterFirstPass = [vad.nbClearCalls, plan.nbClearCalls, asr.nbClearCalls];

            await invalidator.invalidateOutdatedSteps();

            // the invalidated items carry no version: the next pass skips them
            expect(vad.nbClearCalls).toBe(nbClearsAfterFirstPass[0]);
            expect(plan.nbClearCalls).toBe(nbClearsAfterFirstPass[1]);
            expect(asr.nbClearCalls).toBe(nbClearsAfterFirstPass[2]);
        });
    });

    describe('invalidateOutdatedSteps with the audio gone', () => {
        const OLD_ATTRIBUTION_VERSION = 'speaker-campp@1.1.0';
        const OLD_SUMMARY_VERSION = 'encounter-summary@2.1.0';
        const keepLog = '[StepInvalidator] replaced results kept, audio no longer readable';

        /** The real dependency chain around the attribution: the summary is the
         * only step that never reads the recording. Every upstream step produced
         * its output, so an invalidation of the attribution rewinds its own branch.
         */
        const attributionChain = (): FakeStep[] => {
            const asr = new FakeStep(StepKey.Asr, [], CursorUnit.SegmentIndex, 'asr@1', undefined, async () => true);
            const attribution = new FakeStep(
                StepKey.SpeakerAttribution,
                [StepKey.Asr],
                CursorUnit.ClipIndex,
                'speaker-campp@2.0.0',
                undefined,
                async () => true,
            );
            attribution.isAudioRequired = true;
            attribution.supersededVersions = [OLD_ATTRIBUTION_VERSION];
            const prosody = new FakeStep(
                StepKey.Prosody,
                [StepKey.SpeakerAttribution],
                CursorUnit.TurnIndex,
                'prosody@1',
                undefined,
                async () => true,
            );
            const summary = new FakeStep(
                StepKey.EncounterSummary,
                [StepKey.SpeakerAttribution, StepKey.Prosody],
                CursorUnit.BlockIndex,
                'encounter-summary@2.2.0',
                undefined,
                async () => true,
            );

            return [asr, attribution, prosody, summary];
        };

        const complete = async (items: readonly QueueItem[], modelVersion: string): Promise<void> => {
            for (const item of items) {
                item.setStatus(QueueItemStatus.Completed);
                item.setProcessingOffset(3);
                item.setModelVersion(modelVersion);
            }
            await orm.em.flush();
        };

        it('keeps the replaced attribution and everything it feeds when the audio is gone', async () => {
            const steps = attributionChain();
            const [asr, attribution, prosody, summary] = steps;
            await makeQueue(steps).ensureQueueForEncounter(encounter);
            const asrItem = await itemOf(StepKey.Asr);
            const attributionItem = await itemOf(StepKey.SpeakerAttribution);
            const prosodyItem = await itemOf(StepKey.Prosody);
            const summaryItem = await itemOf(StepKey.EncounterSummary);
            await complete([asrItem, attributionItem, prosodyItem, summaryItem], OLD_ATTRIBUTION_VERSION);

            await makeInvalidator(steps).invalidateOutdatedSteps();

            for (const runner of [asr, attribution, prosody, summary]) {
                expect(runner.nbClearCalls).toBe(0);
            }
            for (const item of [asrItem, attributionItem, prosodyItem, summaryItem]) {
                expect(item.getStatus()).toBe(QueueItemStatus.Completed);
                expect(item.getProcessingOffset()).toBe(3);
                expect(item.getModelVersion()).toBe(OLD_ATTRIBUTION_VERSION);
            }
        });

        it('logs the kept version with the encounter and step only', async () => {
            const steps = attributionChain();
            await makeQueue(steps).ensureQueueForEncounter(encounter);
            await complete(
                [
                    await itemOf(StepKey.Asr),
                    await itemOf(StepKey.SpeakerAttribution),
                    await itemOf(StepKey.Prosody),
                    await itemOf(StepKey.EncounterSummary),
                ],
                OLD_ATTRIBUTION_VERSION,
            );

            await makeInvalidator(steps).invalidateOutdatedSteps();

            expect(logger.info).toHaveBeenCalledWith(keepLog, {
                encounterUuid: encounter.getUuid(),
                step: StepKey.SpeakerAttribution,
            });
        });

        it('keeps the replaced results when the audio file cannot be read', async () => {
            const steps = attributionChain();
            const [, attribution, prosody] = steps;
            mockFileState.throwing.add('file:///audio/session.dat');
            await makeQueue(steps).ensureQueueForEncounter(encounter);
            const attributionItem = await itemOf(StepKey.SpeakerAttribution);
            const prosodyItem = await itemOf(StepKey.Prosody);
            await complete(
                [
                    await itemOf(StepKey.Asr),
                    attributionItem,
                    prosodyItem,
                    await itemOf(StepKey.EncounterSummary),
                ],
                OLD_ATTRIBUTION_VERSION,
            );

            await makeInvalidator(steps).invalidateOutdatedSteps();

            expect(attribution.nbClearCalls).toBe(0);
            expect(prosody.nbClearCalls).toBe(0);
            expect(attributionItem.getStatus()).toBe(QueueItemStatus.Completed);
            expect(attributionItem.getModelVersion()).toBe(OLD_ATTRIBUTION_VERSION);
            expect(logger.info).toHaveBeenCalledWith(keepLog, {
                encounterUuid: encounter.getUuid(),
                step: StepKey.SpeakerAttribution,
            });
        });

        it('keeps the replaced results while one of the audio files is missing', async () => {
            const steps = attributionChain();
            const [, attribution] = steps;
            encounter.setEncryptedAudioPaths(['/audio/session-1.dat', '/audio/session-2.dat']);
            await orm.em.flush();
            mockFileState.existing.add('file:///audio/session-1.dat');
            await makeQueue(steps).ensureQueueForEncounter(encounter);
            const attributionItem = await itemOf(StepKey.SpeakerAttribution);
            await complete(
                [
                    await itemOf(StepKey.Asr),
                    attributionItem,
                    await itemOf(StepKey.Prosody),
                    await itemOf(StepKey.EncounterSummary),
                ],
                OLD_ATTRIBUTION_VERSION,
            );

            await makeInvalidator(steps).invalidateOutdatedSteps();

            expect(attribution.nbClearCalls).toBe(0);
            expect(attributionItem.getStatus()).toBe(QueueItemStatus.Completed);
            expect(attributionItem.getModelVersion()).toBe(OLD_ATTRIBUTION_VERSION);
        });

        it('replays the replaced attribution when its audio is still readable', async () => {
            const steps = attributionChain();
            const [asr, attribution, prosody, summary] = steps;
            mockFileState.existing.add('file:///audio/session.dat');
            await makeQueue(steps).ensureQueueForEncounter(encounter);
            const asrItem = await itemOf(StepKey.Asr);
            const attributionItem = await itemOf(StepKey.SpeakerAttribution);
            const prosodyItem = await itemOf(StepKey.Prosody);
            const summaryItem = await itemOf(StepKey.EncounterSummary);
            await complete([asrItem, attributionItem, prosodyItem, summaryItem], OLD_ATTRIBUTION_VERSION);

            await makeInvalidator(steps).invalidateOutdatedSteps();

            expect(asr.nbClearCalls).toBe(0);
            for (const runner of [attribution, prosody, summary]) {
                expect(runner.nbClearCalls).toBe(1);
            }
            expect(attributionItem.getStatus()).toBe(QueueItemStatus.Pending);
            expect(attributionItem.getProcessingOffset()).toBe(0);
            expect(attributionItem.getModelVersion()).toBe('');
            expect(asrItem.getStatus()).toBe(QueueItemStatus.Completed);
            expect(asrItem.getModelVersion()).toBe(OLD_ATTRIBUTION_VERSION);
            expect(logger.info).not.toHaveBeenCalled();
        });

        it('recomputes a replaced summary without the audio once the upstream produced', async () => {
            const steps = attributionChain();
            const [asr, attribution, prosody, summary] = steps;
            summary.supersededVersions = [OLD_SUMMARY_VERSION];
            await makeQueue(steps).ensureQueueForEncounter(encounter);
            const asrItem = await itemOf(StepKey.Asr);
            const attributionItem = await itemOf(StepKey.SpeakerAttribution);
            const prosodyItem = await itemOf(StepKey.Prosody);
            const summaryItem = await itemOf(StepKey.EncounterSummary);
            await complete([asrItem, attributionItem, prosodyItem, summaryItem], OLD_SUMMARY_VERSION);

            await makeInvalidator(steps).invalidateOutdatedSteps();

            expect(summary.nbClearCalls).toBe(1);
            expect(summaryItem.getStatus()).toBe(QueueItemStatus.Pending);
            expect(summaryItem.getProcessingOffset()).toBe(0);
            expect(summaryItem.getModelVersion()).toBe('');
            for (const runner of [asr, attribution, prosody]) {
                expect(runner.nbClearCalls).toBe(0);
            }
            for (const item of [asrItem, attributionItem, prosodyItem]) {
                expect(item.getStatus()).toBe(QueueItemStatus.Completed);
                expect(item.getModelVersion()).toBe(OLD_SUMMARY_VERSION);
            }
            expect(logger.info).not.toHaveBeenCalled();
        });
    });
});
