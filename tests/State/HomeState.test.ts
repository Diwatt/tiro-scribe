/**
 * HomeState tests: the waiting-encounters count is read from the queue
 * repository, at construction and on every lifecycle processing-finished event.
 */

import type { MikroORM } from '@mikro-orm/sql';
import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import { Container } from '@/Core/Container';
import type { AppLogger } from '@/Core/AppLogger';
import type { AppRouter } from '@/Core/AppRouter';
import { ENTITY_CLASSES, SpeechTurn, Transcription } from '@/Entity';
import { Encounter } from '@/Entity/Encounter';
import { ExecutionMode } from '@/Entity/ExecutionMode';
import { QueueItem } from '@/Entity/QueueItem';
import { QueueItemStatus } from '@/Entity/QueueItemStatus';
import { StepKey } from '@/Entity/StepKey';
import { CursorUnit } from '@/Entity/CursorUnit';
import { Therapist } from '@/Entity/Therapist';
import type { Installer } from '@/InferenceModel/Installation/Installer';
import { PipelineLifecycle } from '@/Pipeline';
import { EncounterRepository } from '@/Repository/EncounterRepository';
import type { QueueItemRepository } from '@/Repository/QueueItemRepository';
import { EncounterScreenDisplay } from '@/Screen/Display/EncounterScreenDisplay';
import { Localization } from '@/Localization';
import { HomeState } from '@/State/HomeState';
import { createTestOrm } from '../helpers/mikroOrm';

dayjs.extend(utc);

// HomeState constructs a WifiVerifier: the two expo ESM modules stay outside
// these tests, which exercise only the waiting count.
jest.mock(
    'expo-network',
    () => ({
        getNetworkStateAsync: jest.fn(async () => ({ isConnected: true, isInternetReachable: true })),
    }),
);
jest.mock(
    'expo-intent-launcher',
    () => ({
        ActivityAction: { WIRELESS_SETTINGS: 'android.settings.WIRELESS_SETTINGS' },
        openSettings: jest.fn(async () => {}),
    }),
);

const makeLogger = (): AppLogger =>
    ({ debug: jest.fn(), error: jest.fn(), info: jest.fn(), warn: jest.fn() } as unknown as AppLogger);

describe('HomeState', () => {
    let orm: InstanceType<typeof MikroORM>;
    let queueItemRepository: QueueItemRepository;
    let encounterRepository: EncounterRepository;
    let processingListener: ((nbJobs: number) => void) | null;
    let homeState: HomeState;

    const tick = async (): Promise<void> => {
        await new Promise((resolve) => setTimeout(resolve, 0));
    };

    const buildState = (): void => {
        const lifecycle = {
            onProcessingFinished: jest.fn((listener: (nbJobs: number) => void): (() => void) => {
                processingListener = listener;

                return () => {};
            }),
        } as unknown as PipelineLifecycle;
        homeState = new HomeState(
            makeLogger(),
            {} as AppRouter,
            {} as Installer,
            queueItemRepository,
            encounterRepository,
            new EncounterScreenDisplay(new Localization()),
            lifecycle,
        );
    };

    const seedEncounterWithTranscription = async (uuid: string, createdAt: string, excerpt: string): Promise<void> => {
        const em = orm.em;
        const therapist = new Therapist({});
        const encounter = new Encounter({
            uuid,
            encryptedAudioPaths: ['/audio/a.dat'],
            therapistId: therapist.uuid,
            languageTag: 'fr',
            createdAt: dayjs.utc(createdAt),
        });
        await em.persist(therapist);
        await em.persist(encounter);
        await em.flush();
        if (excerpt !== '') {
            await em.persist(
                new Transcription({
                    encounterId: encounter.uuid,
                    modelName: 'asr-whisper-large-v3-turbo-int8',
                    modelVersion: '3.1',
                    speechTurns: [new SpeechTurn(`turn-${uuid}`, 0, 1_200, excerpt, 'patient', 0.9)],
                }),
            );
            await em.flush();
        }
    };

    const seedOnePendingEncounter = async (): Promise<QueueItem> => {
        const em = orm.em;
        const therapist = new Therapist({});
        const encounter = new Encounter({ encryptedAudioPaths: ['/audio/a.dat'], therapistId: therapist.uuid, languageTag: 'fr' });
        const item = QueueItem.createForStep(encounter.uuid, '/audio/a.dat', StepKey.Vad, CursorUnit.Ms, ExecutionMode.Background);
        await em.persist(therapist);
        await em.persist(encounter);
        await em.persist(item);
        await em.flush();

        return item;
    };

    beforeEach(async () => {
        orm = await createTestOrm(ENTITY_CLASSES);
        queueItemRepository = orm.em.getRepository(QueueItem) as unknown as QueueItemRepository;
        encounterRepository = orm.em.getRepository(Encounter) as unknown as EncounterRepository;
        processingListener = null;
    });

    afterEach(async () => {
        await orm.close(true);
    });

    it('counts the waiting encounters at construction', async () => {
        await seedOnePendingEncounter();

        buildState();
        await tick();

        expect(homeState.nbWaitingEncounters.get()).toBe(1);
    });

    it('refreshes the count when a processing pass finishes', async () => {
        const item = await seedOnePendingEncounter();

        buildState();
        await tick();
        expect(homeState.nbWaitingEncounters.get()).toBe(1);

        item.setStatus(QueueItemStatus.Completed);
        await orm.em.flush();
        processingListener?.(0);
        await tick();

        expect(homeState.nbWaitingEncounters.get()).toBe(0);
    });

    it('lists the persisted encounters newest first with their transcript excerpt', async () => {
        await seedEncounterWithTranscription('enc-older', '2026-11-04T10:30:00Z', '');
        await seedEncounterWithTranscription('enc-newer', '2026-11-12T09:00:00Z', 'Rather better. I sleep a little more.');

        buildState();
        await tick();

        const recent = homeState.recentEncounters.get();
        expect(recent.map((preview) => preview.id)).toEqual(['enc-newer', 'enc-older']);
        expect(recent[0].excerpt).toBe('Rather better. I sleep a little more.');
        expect(recent[0].when).toBe('Thursday');
        expect(recent[1].excerpt).toBe('');
    });

    it('refreshes the recent list when a processing pass finishes', async () => {
        await seedEncounterWithTranscription('enc-first', '2026-11-04T10:30:00Z', '');

        buildState();
        await tick();
        expect(homeState.recentEncounters.get().map((preview) => preview.id)).toEqual(['enc-first']);

        await seedEncounterWithTranscription('enc-second', '2026-11-12T09:00:00Z', 'The opening words');
        processingListener?.(0);
        await tick();

        expect(homeState.recentEncounters.get().map((preview) => preview.id)).toEqual(['enc-second', 'enc-first']);
        expect(homeState.recentEncounters.get()[0].excerpt).toBe('The opening words');
    });
});
