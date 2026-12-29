jest.mock('@/Core/Container', () => ({
    Container: {
        register: jest.fn(),
        get: jest.fn(() => undefined),
    },
}));

jest.mock('react-native-blob-util', () => ({
    __esModule: true,
    default: { fs: { dirs: { SDCardDir: '' } } },
}));

import type { AppLogger } from '@/Core/AppLogger';
import type { Encounter } from '@/Entity/Encounter';
import { EncounterStatus } from '@/Entity/Value/EncounterStatus';
import { QueueItemStatus } from '@/Entity/Value/QueueItemStatus';
import { StepKey } from '@/Entity/Value/StepKey';
import type { Clock, PipelineLifecycle } from '@/Pipeline';
import type { EncounterRepository } from '@/Repository/EncounterRepository';
import type { QueueItemRepository } from '@/Repository/QueueItemRepository';
import type { TherapistRepository } from '@/Repository/TherapistRepository';
import { ScenarioException } from '@/Scenario/Exception/ScenarioException';
import { ScenarioIngestor } from '@/Scenario/ScenarioIngestor';
import type { ScenarioAudioEncryptor } from '@/Scenario/ScenarioAudioEncryptor';
import type { ScenarioIngestJournal } from '@/Scenario/ScenarioIngestJournal';
import type { ScenarioPackLocation } from '@/Scenario/ScenarioPackLocation';
import { ScenarioEncryptedAudio } from '@/Scenario/Value/ScenarioEncryptedAudio';
import { ScenarioPack } from '@/Scenario/Value/ScenarioPack';

const makePack = (): ScenarioPack =>
    ScenarioPack.fromJson({
        version: 1,
        packId: 'metamorphose',
        guests: [
            {
                id: 'guest-1',
                label: 'Invité 1',
                sessions: [
                    {
                        id: 'g1-s1',
                        file: 'guest-1/s1.wav',
                        recordedAt: '2026-01-05T09:00:00.000Z',
                        durationSec: 1500,
                    },
                    {
                        id: 'g1-s2',
                        file: 'guest-1/s2.wav',
                        recordedAt: '2026-01-08T09:00:00.000Z',
                        durationSec: 1440,
                    },
                ],
            },
            {
                id: 'guest-2',
                label: 'Invité 2',
                sessions: [
                    {
                        id: 'g2-s1',
                        file: 'guest-2/s1.wav',
                        recordedAt: '2026-01-05T09:00:00.000Z',
                        durationSec: 1490,
                    },
                ],
            },
        ],
    });

const makeHarness = (options: { ingestedIds?: string[]; therapist?: { getUuid: () => string } | null } = {}) => {
    const events: string[] = [];
    const ingested = new Set(options.ingestedIds ?? []);
    const pollCounts = new Map<string, number>();
    const journal = {
        read: jest.fn(async () => new Set(ingested)),
        add: jest.fn(async (sessionId: string) => {
            ingested.add(sessionId);
            events.push(`journal:${sessionId}`);
        }),
    };
    const encryptor = {
        encrypt: jest.fn(async (sourcePath: string, sessionId: string) => {
            events.push(`encrypt:${sourcePath}`);

            return new ScenarioEncryptedAudio(`/documents/${sessionId}.dat`, 60_000);
        }),
    };
    const encounterRepository = {
        persist: jest.fn(async (encounter: Encounter) => {
            events.push(`persist:${encounter.getUuid()}`);

            return encounter;
        }),
    };
    const queueItemRepository = {
        findByEncounter: jest.fn(async (encounterId: string) => {
            const count = (pollCounts.get(encounterId) ?? 0) + 1;
            pollCounts.set(encounterId, count);
            const status = count >= 2 ? QueueItemStatus.Completed : QueueItemStatus.Running;
            events.push(`poll:${encounterId}:${status}`);

            return [{ getStatus: () => status, getStep: () => StepKey.Asr }];
        }),
    };
    const therapistRepository = {
        findCurrent: jest.fn(async () =>
            options.therapist === undefined ? { getUuid: () => 'therapist-1' } : options.therapist,
        ),
    };
    const pipeline = {
        enqueueEncounter: jest.fn(async () => {
            events.push('enqueue');
        }),
        requestProcessing: jest.fn(),
    };
    const clock: Clock = { now: jest.fn(() => 1000), sleep: jest.fn(async () => undefined) };
    const logger = { debug: jest.fn(), error: jest.fn(), info: jest.fn(), warn: jest.fn() } as unknown as AppLogger;
    const packLocation = { getFilePath: jest.fn((relative: string) => `/pack/${relative}`) };
    const ingestor = new ScenarioIngestor(
        packLocation as unknown as ScenarioPackLocation,
        encryptor as unknown as ScenarioAudioEncryptor,
        journal as unknown as ScenarioIngestJournal,
        encounterRepository as unknown as EncounterRepository,
        queueItemRepository as unknown as QueueItemRepository,
        therapistRepository as unknown as TherapistRepository,
        pipeline as unknown as PipelineLifecycle,
        clock,
        logger,
    );

    return {
        ingestor,
        events,
        journal,
        encryptor,
        encounterRepository,
        queueItemRepository,
        therapistRepository,
        pipeline,
        clock,
    };
};

describe('ScenarioIngestor', () => {
    it('ingests every guest one session at a time, in manifest order', async () => {
        const harness = makeHarness();
        const onProgress = jest.fn();

        const result = await harness.ingestor.ingestAll(makePack(), onProgress);

        expect(result.isPaused).toBe(false);
        expect(result.nbIngestedSessions).toBe(3);
        expect(harness.encryptor.encrypt.mock.calls.map((call) => call[0])).toEqual([
            '/pack/guest-1/s1.wav',
            '/pack/guest-1/s2.wav',
            '/pack/guest-2/s1.wav',
        ]);
        expect(harness.pipeline.enqueueEncounter).toHaveBeenCalledTimes(3);
        expect(onProgress).toHaveBeenCalled();
        expect(onProgress.mock.calls.at(-1)?.[0].guest.id).toBe('guest-2');
    });

    it('waits for the pipeline to complete a session before starting the next one', async () => {
        const harness = makeHarness();

        await harness.ingestor.ingestAll(makePack(), jest.fn());

        const events = harness.events;
        const firstEncrypt = events.indexOf('encrypt:/pack/guest-1/s1.wav');
        const secondEncrypt = events.indexOf('encrypt:/pack/guest-1/s2.wav');
        const completedPollsBeforeSecond = events
            .slice(firstEncrypt, secondEncrypt)
            .filter((event) => event.endsWith(`:${QueueItemStatus.Completed}`));

        expect(firstEncrypt).toBeGreaterThanOrEqual(0);
        expect(completedPollsBeforeSecond.length).toBe(1);
        expect(events.filter((event) => event === 'enqueue').length).toBe(3);
    });

    it('persists each encounter at its manifest date and in ToProcess state', async () => {
        const harness = makeHarness();

        await harness.ingestor.ingestAll(makePack(), jest.fn());

        const firstEncounter = (
            harness.encounterRepository.persist.mock.calls[0] as unknown as [Encounter]
        )[0];
        expect(firstEncounter.getCreatedAt().toISOString()).toBe('2026-01-05T09:00:00.000Z');
        expect(firstEncounter.getStatus()).toBe(EncounterStatus.ToProcess);
        expect(firstEncounter.getEncryptedAudioPaths()).toHaveLength(1);
        expect(firstEncounter.getEncryptedAudioPaths()[0]).toContain(firstEncounter.getSessionId());
    });

    it('skips the sessions already recorded in the journal', async () => {
        const harness = makeHarness({ ingestedIds: ['g1-s1', 'g1-s2'] });

        const result = await harness.ingestor.ingestAll(makePack(), jest.fn());

        expect(result.nbIngestedSessions).toBe(1);
        expect(harness.encryptor.encrypt.mock.calls.map((call) => call[0])).toEqual(['/pack/guest-2/s1.wav']);
        expect(harness.journal.add).toHaveBeenCalledTimes(1);
    });

    it('stops at the next session boundary when paused, and resumes without duplicating', async () => {
        const harness = makeHarness();
        const originalEncrypt = harness.encryptor.encrypt.getMockImplementation();
        harness.encryptor.encrypt.mockImplementationOnce(async (sourcePath: string, sessionId: string) => {
            harness.ingestor.pause();

            return originalEncrypt?.(sourcePath, sessionId) as Promise<ScenarioEncryptedAudio>;
        });

        const paused = await harness.ingestor.ingestAll(makePack(), jest.fn());

        expect(paused.isPaused).toBe(true);
        expect(paused.nbIngestedSessions).toBe(1);
        expect(harness.encryptor.encrypt).toHaveBeenCalledTimes(1);

        harness.ingestor.resume();
        const resumed = await harness.ingestor.ingestAll(makePack(), jest.fn());

        expect(resumed.isPaused).toBe(false);
        expect(resumed.nbIngestedSessions).toBe(2);
        expect(harness.encryptor.encrypt).toHaveBeenCalledTimes(3);
    });

    it('ingests only the requested guest', async () => {
        const harness = makeHarness();

        const result = await harness.ingestor.ingestGuest(makePack(), 'guest-2', jest.fn());

        expect(result.nbIngestedSessions).toBe(1);
        expect(harness.encryptor.encrypt.mock.calls.map((call) => call[0])).toEqual(['/pack/guest-2/s1.wav']);
    });

    it('rejects an unknown guest id', async () => {
        const harness = makeHarness();

        await expect(harness.ingestor.ingestGuest(makePack(), 'nobody', jest.fn())).rejects.toThrow(ScenarioException);
    });

    it('fails when no therapist is on file', async () => {
        const harness = makeHarness({ therapist: null });

        await expect(harness.ingestor.ingestAll(makePack(), jest.fn())).rejects.toThrow(ScenarioException);
        expect(harness.encryptor.encrypt).not.toHaveBeenCalled();
    });

    it('fails when a session never leaves the pipeline', async () => {
        const harness = makeHarness();
        harness.queueItemRepository.findByEncounter.mockImplementation(async () => [
            { getStatus: () => QueueItemStatus.Running, getStep: () => StepKey.Asr },
        ]);
        let nowMs = 0;
        (harness.clock.now as jest.Mock).mockImplementation(() => {
            nowMs += ScenarioIngestor.SESSION_TIMEOUT_MS;

            return nowMs;
        });

        await expect(harness.ingestor.ingestAll(makePack(), jest.fn())).rejects.toThrow(/timeout/i);
    });
});
