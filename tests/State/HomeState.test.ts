/**
 * HomeState tests: the waiting-encounters count is read from the queue
 * repository, at construction and on every lifecycle processing-finished event.
 */

import type { MikroORM } from '@mikro-orm/sql';
import { Container } from '@/Core/Container';
import type { AppLogger } from '@/Core/AppLogger';
import type { AppRouter } from '@/Core/AppRouter';
import { ENTITY_CLASSES } from '@/Entity';
import { Encounter } from '@/Entity/Encounter';
import { ExecutionMode } from '@/Entity/ExecutionMode';
import { QueueItem } from '@/Entity/QueueItem';
import { QueueItemStatus } from '@/Entity/QueueItemStatus';
import { StepKey } from '@/Entity/StepKey';
import { CursorUnit } from '@/Entity/CursorUnit';
import { Therapist } from '@/Entity/Therapist';
import type { Installer } from '@/InferenceModel/Installation/Installer';
import { PipelineLifecycle } from '@/Pipeline';
import type { QueueItemRepository } from '@/Repository/QueueItemRepository';
import { HomeState } from '@/State/HomeState';
import { createTestOrm } from '../helpers/mikroOrm';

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
    let processingListener: ((nbUnits: number) => void) | null;
    let homeState: HomeState;

    const tick = async (): Promise<void> => {
        await new Promise((resolve) => setTimeout(resolve, 0));
    };

    const buildState = (): void => {
        const lifecycle = {
            onProcessingFinished: jest.fn((listener: (nbUnits: number) => void): (() => void) => {
                processingListener = listener;

                return () => {};
            }),
        } as unknown as PipelineLifecycle;
        homeState = new HomeState(
            makeLogger(),
            {} as AppRouter,
            {} as Installer,
            queueItemRepository,
            lifecycle,
        );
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
});
