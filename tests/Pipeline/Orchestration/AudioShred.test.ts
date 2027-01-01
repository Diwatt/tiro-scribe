/**
 * Audio shred regression at pass end: a real PipelineWorker pass over two
 * audio steps must persist the last completed checkpoint before AudioDestroyer
 * reads the queue and releases the recording. An earlier job never shreds, a
 * failed shred keeps the completion and the boot sweep destroys the leftover.
 */

import type { MikroORM } from '@mikro-orm/sql';
import { RecordedFile, SecureRecorder } from 'secure-recorder';
import { AppLogger } from '@/Core/AppLogger';
import { Container } from '@/Core/Container';
import { ENTITY_CLASSES } from '@/Entity';
import { Encounter } from '@/Entity/Encounter';
import { QueueItem } from '@/Entity/QueueItem';
import { Therapist } from '@/Entity/Therapist';
import { CursorUnit } from '@/Entity/Value/CursorUnit';
import { EncounterStatus } from '@/Entity/Value/EncounterStatus';
import { QueueItemStatus } from '@/Entity/Value/QueueItemStatus';
import { StepKey } from '@/Entity/Value/StepKey';
import { ModelUnavailableException } from '@/Exception';
import type { Clock } from '@/Pipeline/Clock';
import { ActiveRecordingTracker } from '@/Pipeline/DeviceState/ActiveRecordingTracker';
import { ModelCache } from '@/Pipeline/ModelLoading/ModelCache';
import { PipelineWorker } from '@/Pipeline/Orchestration/PipelineWorker';
import { StepGraph } from '@/Pipeline/Orchestration/StepGraph';
import { StepQueue } from '@/Pipeline/Orchestration/StepQueue';
import { EncounterStorage } from '@/Pipeline/Orchestration/Value/EncounterStorage';
import { ProcessingProfile } from '@/Pipeline/Orchestration/Value/ProcessingProfile';
import { AbandonedAudioDestroyer } from '@/Pipeline/Recording/AbandonedAudioDestroyer';
import { AudioDestroyer } from '@/Pipeline/Recording/AudioDestroyer';
import { Policy } from '@/Pipeline/Throttle/Pace/Policy';
import { Preference } from '@/Pipeline/Throttle/Pace/Value/Preference';
import { StrainSlowdown } from '@/Pipeline/Throttle/Pace/StrainSlowdown';
import { Reserver } from '@/Pipeline/Throttle/Resource/Reserver';
import type { EncounterRepository } from '@/Repository/EncounterRepository';
import type { QueueItemRepository } from '@/Repository/QueueItemRepository';
import type { TherapistRepository } from '@/Repository/TherapistRepository';
import { createTestOrm } from '../../helpers/mikroOrm';
import { FakeStep } from '../Step/StepTestHarness';
import { FakeDeviceStateReader, makeStepJobThrottlerParts, nominalState } from '../Throttle/ThrottleTestHarness';

jest.mock('secure-recorder', () => ({
    ...jest.requireActual('secure-recorder'),
    SecureRecorder: {
        destroy: jest.fn(),
        getRecordedFiles: jest.fn(),
    },
}));

const AUDIO_PATH = '/audio/session.dat';

const makeLogger = (): AppLogger =>
    ({
        debug: jest.fn(),
        error: jest.fn(),
        info: jest.fn(),
        warn: jest.fn(),
        getChannel: jest.fn(() => ({ logEvent: jest.fn(), getFile: jest.fn() })),
    }) as unknown as AppLogger;

class InstantClock implements Clock {
    private currentTimeMs = 0;

    public now(): number {
        return this.currentTimeMs;
    }

    public async sleep(durationMs: number): Promise<void> {
        this.currentTimeMs += durationMs;
    }
}

class NoModelLoader {
    public async load(capability: string): Promise<unknown> {
        throw new ModelUnavailableException(`no simulated model for ${capability}`);
    }

    public async unload(): Promise<void> {}
}

class FixedJobStep extends FakeStep {
    public constructor(key: StepKey, dependsOn: readonly StepKey[], nbJobs: number, isAudioRequired: boolean) {
        super(key, dependsOn, CursorUnit.Ms, 'shred@1', async (_encounterId, cursor) => cursor < nbJobs);
        this.isAudioRequired = isAudioRequired;
    }
}

describe('Audio shred at pass end', () => {
    let orm: MikroORM;
    let encounter: Encounter;
    let graph: StepGraph;
    let queueItemRepository: QueueItemRepository;
    let encounterRepository: EncounterRepository;
    let therapistRepository: TherapistRepository;
    let logger: AppLogger;

    const buildWorker = (): PipelineWorker => {
        const clock = new InstantClock();
        const throttleParts = makeStepJobThrottlerParts(
            new FakeDeviceStateReader(nominalState()),
            new Policy(new Preference(false), new StrainSlowdown()),
            clock,
            new Reserver(new ModelCache(new NoModelLoader()), async () => false),
            logger,
        );
        const audioDestroyer = new AudioDestroyer(queueItemRepository, encounterRepository, graph, logger);

        return new PipelineWorker(
            graph,
            new EncounterStorage(queueItemRepository, encounterRepository, audioDestroyer),
            throttleParts.stepJobThrottler,
            clock,
            logger,
        );
    };

    beforeEach(async () => {
        orm = await createTestOrm(ENTITY_CLASSES);
        logger = makeLogger();
        Container.register(AppLogger, () => logger, true);
        const em = orm.em;
        const therapist = new Therapist({});
        em.persist(therapist);
        encounter = new Encounter({
            encryptedAudioPaths: [AUDIO_PATH],
            therapistId: therapist.uuid,
            languageTag: 'fr',
        });
        em.persist(encounter);
        await em.flush();
        queueItemRepository = em.getRepository(QueueItem) as unknown as QueueItemRepository;
        encounterRepository = em.getRepository(Encounter) as unknown as EncounterRepository;
        therapistRepository = em.getRepository(Therapist) as unknown as TherapistRepository;
        graph = new StepGraph([
            new FixedJobStep(StepKey.Vad, [], 2, true),
            new FixedJobStep(StepKey.Asr, [StepKey.Vad], 2, true),
        ]);
        await new StepQueue(
            graph,
            queueItemRepository,
            encounterRepository,
            therapistRepository,
            ProcessingProfile.default(),
        ).ensureQueueForEncounter(encounter);
        const vad = await queueItemRepository.findByEncounterAndStep(encounter.getUuid(), StepKey.Vad);
        vad?.setPriority(2);
        if (vad != null) {
            await queueItemRepository.persist(vad);
        }
        (SecureRecorder.destroy as jest.Mock).mockReset();
        (SecureRecorder.getRecordedFiles as jest.Mock).mockReset();
    });

    afterEach(async () => {
        await orm.close(true);
    });

    it('shreds on the last audio job only, after its completed checkpoint is persisted', async () => {
        const events: string[] = [];
        const originalPersist = queueItemRepository.persist.bind(queueItemRepository);
        jest.spyOn(queueItemRepository, 'persist').mockImplementation(async (item) => {
            const persisted = await originalPersist(item);
            if (item.getStatus() !== QueueItemStatus.Running) {
                events.push(`persist:${item.getStep()}:${item.getStatus()}:${item.getProcessingOffset()}`);
            }

            return persisted;
        });
        (SecureRecorder.destroy as jest.Mock).mockImplementation(async (audioPath: string): Promise<void> => {
            const items = await queueItemRepository.findByEncounter(encounter.getUuid());
            const states = items
                .map((item) => `${item.getStep()}:${item.getStatus()}:${item.getProcessingOffset()}`)
                .sort()
                .join(',');
            events.push(`shred:${audioPath}:${states}`);
        });

        const nbJobs = await buildWorker().processPending();

        expect(nbJobs).toBe(4);
        expect(events).toEqual([
            'persist:vad:pending:1',
            'persist:vad:completed:2',
            'persist:asr:pending:1',
            'persist:asr:completed:2',
            `shred:${AUDIO_PATH}:asr:completed:2,vad:completed:2`,
        ]);
        expect(SecureRecorder.destroy).toHaveBeenCalledTimes(1);
    });

    it('keeps the completed item and lets the boot sweep shred after a failed shred', async () => {
        const events: string[] = [];
        let isAudioOnDisk = true;
        (SecureRecorder.destroy as jest.Mock)
            .mockImplementationOnce(async (audioPath: string): Promise<void> => {
                events.push(`destroy-failed:${audioPath}`);
                throw new Error('disk busy');
            })
            .mockImplementation(async (audioPath: string): Promise<void> => {
                events.push(`destroy-ok:${audioPath}`);
                isAudioOnDisk = false;
            });
        (SecureRecorder.getRecordedFiles as jest.Mock).mockImplementation(async (): Promise<readonly RecordedFile[]> =>
            isAudioOnDisk ? [new RecordedFile(AUDIO_PATH, 1_024)] : [],
        );

        const nbJobs = await buildWorker().processPending();

        expect(nbJobs).toBe(4);
        const vad = await queueItemRepository.findByEncounterAndStep(encounter.getUuid(), StepKey.Vad);
        const asr = await queueItemRepository.findByEncounterAndStep(encounter.getUuid(), StepKey.Asr);
        expect(vad?.getStatus()).toBe(QueueItemStatus.Completed);
        expect(asr?.getStatus()).toBe(QueueItemStatus.Completed);
        expect(asr?.getProcessingOffset()).toBe(2);
        const reloaded = await encounterRepository.findOne({ uuid: encounter.getUuid() });
        expect(reloaded?.getStatus()).toBe(EncounterStatus.Completed);
        expect(logger.warn).toHaveBeenCalledWith('[AudioDestroyer] encrypted audio shred failed', {
            encounterUuid: encounter.getUuid(),
            message: 'disk busy',
        });
        expect(events).toEqual([`destroy-failed:${AUDIO_PATH}`]);
        expect(isAudioOnDisk).toBe(true);

        const bootDestroyer = new AbandonedAudioDestroyer(
            encounterRepository,
            queueItemRepository,
            therapistRepository,
            new ActiveRecordingTracker(),
            graph,
            logger,
        );
        await bootDestroyer.destroy();

        expect(events).toEqual([`destroy-failed:${AUDIO_PATH}`, `destroy-ok:${AUDIO_PATH}`]);
        expect(isAudioOnDisk).toBe(false);
    });
});
