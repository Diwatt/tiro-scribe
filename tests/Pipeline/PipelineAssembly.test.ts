/**
 * PipelineAssembly tests: the class wires the whole socle - the declared
 * graph (vad, windowing, asr in dependency order), the queue, the
 * invalidator and the worker over the same repositories - and a lifecycle
 * built on it drains a pending encounter to a completed transcript.
 */

import { ENTITY_CLASSES } from '@/Entity';
import { AsrWindow } from '@/Entity/AsrWindow';
import { Encounter } from '@/Entity/Encounter';
import { SpokenPhrase } from '@/Entity/SpokenPhrase';
import { StepKey } from '@/Entity/StepKey';
import { QueueItem } from '@/Entity/QueueItem';
import { QueueItemStatus } from '@/Entity/QueueItemStatus';
import { Therapist } from '@/Entity/Therapist';
import type { DecryptedStreamReader } from 'secure-recorder';
import { SecureRecorder } from 'secure-recorder';
import type { MikroORM } from '@mikro-orm/sql';
import type { AppLogger } from '@/Core/AppLogger';
import { PcmSampleConverter } from '@/Math';
import { AsrStep, PaceSettings, PipelineAssembly, PipelineLifecycle, ProcessingProfile, VadStep } from '@/Pipeline';
import type { ModelLoader } from '@/Pipeline';
import { ModelCache } from '@/Pipeline/ComputeBudget/ModelCache';
import { QueueItemRepository } from '@/Repository/QueueItemRepository';
import type { AsrWindowRepository } from '@/Repository/AsrWindowRepository';
import type { EncounterRepository } from '@/Repository/EncounterRepository';
import type { SpokenPhraseRepository } from '@/Repository/SpokenPhraseRepository';
import type { TherapistRepository } from '@/Repository/TherapistRepository';
import { createTestOrm } from '../helpers/mikroOrm';
import { FakeClock, FakeDeviceStateReader, nominalState } from './ComputeBudget/ComputeBudgetTestHarness';
import { makeStreamChunks, StepTestEngine, StepTestReader, StepTestVad, TWO_RUN_SCRIPT, WINDOW_MS } from './Step/StepTestHarness';

jest.mock('secure-recorder', () => ({
    SecureRecorder: {
        openDecryptedStream: jest.fn((): Promise<DecryptedStreamReader> => Promise.resolve({} as DecryptedStreamReader)),
        hasPermission: jest.fn(async (): Promise<boolean> => true),
    },
}));

const SPEC_PROBABILITIES = TWO_RUN_SCRIPT(100, 10);
const STREAM_DURATION_MS = SPEC_PROBABILITIES.length * WINDOW_MS;
const STREAM_CHUNKS = makeStreamChunks(SPEC_PROBABILITIES, 16);

const makeLogger = (): AppLogger => ({ debug: jest.fn(), error: jest.fn(), info: jest.fn(), warn: jest.fn() } as unknown as AppLogger);

const engine = new StepTestEngine(Array.from({ length: 20 }, (_, index) => `turn ${index}`));
const vad = new StepTestVad(SPEC_PROBABILITIES);

/** Loads the scripted engines the steps reserve from the budget. */
class TestModelLoader implements ModelLoader {
    public async load(modelId: string): Promise<unknown> {
        if (modelId === VadStep.MODEL_ID) {
            return vad.asVad();
        }
        if (modelId === AsrStep.MODEL_ID) {
            return engine;
        }

        throw new Error(`no test model for ${modelId}`);
    }

    public async unload(): Promise<void> {}
}

describe('PipelineAssembly', () => {
    let orm: InstanceType<typeof MikroORM>;
    let therapist: Therapist;
    let encounter: Encounter;
    let encounterRepository: EncounterRepository;
    let queueItemRepository: QueueItemRepository;
    let spokenPhraseRepository: SpokenPhraseRepository;
    let asrWindowRepository: AsrWindowRepository;

    const itemOf = async (step: StepKey): Promise<QueueItem> => {
        const item = await queueItemRepository.findByEncounterAndStep(encounter.getUuid(), step);
        if (item == null) {
            throw new Error(`missing queue item for step ${step}`);
        }

        return item;
    };

    beforeEach(async () => {
        orm = await createTestOrm(ENTITY_CLASSES);
        const em = orm.em;
        therapist = new Therapist({});
        await em.persist(therapist);
        encounter = new Encounter({ encryptedAudioPaths: ['/audio/session.dat'], therapistId: therapist.uuid, languageTag: 'fr' });
        encounter.setTotalDuration(STREAM_DURATION_MS);
        await em.persist(encounter);
        await em.flush();

        queueItemRepository = em.getRepository(QueueItem) as unknown as QueueItemRepository;
        encounterRepository = em.getRepository(Encounter) as unknown as EncounterRepository;
        spokenPhraseRepository = em.getRepository(SpokenPhrase) as unknown as SpokenPhraseRepository;
        asrWindowRepository = em.getRepository(AsrWindow) as unknown as AsrWindowRepository;

        // Every open gets a fresh reader: each step opens the recording on
        // its own, as in production.
        (SecureRecorder.openDecryptedStream as jest.Mock).mockImplementation(() => {
            const reader = new StepTestReader(STREAM_CHUNKS);

            return Promise.resolve(reader.asReader());
        });
    });

    afterEach(async () => {
        await orm.close(true);
    });

    it('wires the declared graph and the lifecycle built on it drains the encounter', async () => {
        const assembly = new PipelineAssembly(
            new PcmSampleConverter(),
            new ModelCache(new TestModelLoader()),
            encounterRepository,
            queueItemRepository,
            spokenPhraseRepository,
            asrWindowRepository,
            new FakeDeviceStateReader(nominalState()),
            new PaceSettings(false),
            new FakeClock(),
            ProcessingProfile.default(),
            makeLogger(),
        );
        const lifecycle = new PipelineLifecycle(
            assembly.queue,
            assembly.invalidator,
            assembly.worker,
            encounterRepository,
            queueItemRepository,
            makeLogger(),
        );

        expect(assembly.graph.getSteps().map((step) => step.key)).toEqual([StepKey.Vad, StepKey.Windowing, StepKey.Asr]);

        await lifecycle.start();
        await lifecycle.whenIdle();

        expect((await itemOf(StepKey.Vad)).getStatus()).toBe(QueueItemStatus.Completed);
        expect((await itemOf(StepKey.Windowing)).getStatus()).toBe(QueueItemStatus.Completed);
        expect((await itemOf(StepKey.Asr)).getStatus()).toBe(QueueItemStatus.Completed);
    });
});
