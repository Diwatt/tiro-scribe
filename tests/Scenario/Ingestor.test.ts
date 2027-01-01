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
import type { Clock, PipelineLifecycle } from '@/Pipeline';
import type { EncounterRepository } from '@/Repository/EncounterRepository';
import type { TherapistRepository } from '@/Repository/TherapistRepository';
import { ScenarioException } from '@/Scenario/Exception/ScenarioException';
import { Ingestor } from '@/Scenario/Ingestor';
import type { AudioFileEncryptor } from '@/Scenario/AudioFileEncryptor';
import type { IngestJournal } from '@/Scenario/IngestJournal';
import type { PackLocation } from '@/Scenario/PackLocation';
import { EncryptedAudio } from '@/Scenario/Value/EncryptedAudio';
import { IngestPersistence } from '@/Scenario/Value/IngestPersistence';
import { Pack } from '@/Scenario/Value/Pack';
import { PackAudioSource } from '@/Scenario/Value/PackAudioSource';

const makePack = (): Pack =>
    Pack.fromJson({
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
    const journal = {
        getSessionIds: jest.fn(async () => new Set(ingested)),
        add: jest.fn(async (sessionId: string) => {
            ingested.add(sessionId);
            events.push(`journal:${sessionId}`);
        }),
    };
    const encryptor = {
        encryptForSession: jest.fn(async (sourcePath: string, sessionId: string) => {
            events.push(`encrypt:${sourcePath}`);

            return new EncryptedAudio(`/documents/${sessionId}.dat`, 60_000);
        }),
    };
    const encounterRepository = {
        persist: jest.fn(async (encounter: Encounter) => {
            events.push(`persist:${encounter.getUuid()}`);

            return encounter;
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
    const ingestor = new Ingestor(
        new PackAudioSource(packLocation as unknown as PackLocation, encryptor as unknown as AudioFileEncryptor),
        new IngestPersistence(
            encounterRepository as unknown as EncounterRepository,
            therapistRepository as unknown as TherapistRepository,
            journal as unknown as IngestJournal,
        ),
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
        therapistRepository,
        pipeline,
        clock,
    };
};

describe('Ingestor', () => {
    it('ingests every guest one session at a time, in manifest order', async () => {
        const harness = makeHarness();
        const onProgress = jest.fn();

        const result = await harness.ingestor.ingestAll(makePack(), onProgress);

        expect(result.isPaused).toBe(false);
        expect(result.nbIngestedSessions).toBe(3);
        expect(harness.encryptor.encryptForSession.mock.calls.map((call) => call[0])).toEqual([
            '/pack/guest-1/s1.wav',
            '/pack/guest-1/s2.wav',
            '/pack/guest-2/s1.wav',
        ]);
        expect(harness.pipeline.enqueueEncounter).toHaveBeenCalledTimes(3);
        expect(onProgress).toHaveBeenCalled();
        expect(onProgress.mock.calls.at(-1)?.[0].guest.id).toBe('guest-2');
    });

    it('fills the whole queue: each session is sealed then enqueued before the next one', async () => {
        const harness = makeHarness();

        await harness.ingestor.ingestAll(makePack(), jest.fn());

        const shape = harness.events.filter((event) => !event.startsWith('persist:'));

        expect(shape).toEqual([
            'encrypt:/pack/guest-1/s1.wav',
            'enqueue',
            'journal:g1-s1',
            'encrypt:/pack/guest-1/s2.wav',
            'enqueue',
            'journal:g1-s2',
            'encrypt:/pack/guest-2/s1.wav',
            'enqueue',
            'journal:g2-s1',
        ]);
        expect(harness.pipeline.requestProcessing).not.toHaveBeenCalled();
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
        expect(harness.encryptor.encryptForSession.mock.calls.map((call) => call[0])).toEqual(['/pack/guest-2/s1.wav']);
        expect(harness.journal.add).toHaveBeenCalledTimes(1);
    });

    it('stops at the next session boundary when paused, and resumes without duplicating', async () => {
        const harness = makeHarness();
        const originalEncrypt = harness.encryptor.encryptForSession.getMockImplementation();
        harness.encryptor.encryptForSession.mockImplementationOnce(async (sourcePath: string, sessionId: string) => {
            harness.ingestor.pause();

            return originalEncrypt?.(sourcePath, sessionId) as Promise<EncryptedAudio>;
        });

        const paused = await harness.ingestor.ingestAll(makePack(), jest.fn());

        expect(paused.isPaused).toBe(true);
        expect(paused.nbIngestedSessions).toBe(1);
        expect(harness.encryptor.encryptForSession).toHaveBeenCalledTimes(1);

        harness.ingestor.resume();
        const resumed = await harness.ingestor.ingestAll(makePack(), jest.fn());

        expect(resumed.isPaused).toBe(false);
        expect(resumed.nbIngestedSessions).toBe(2);
        expect(harness.encryptor.encryptForSession).toHaveBeenCalledTimes(3);
    });

    it('ingests only the requested guest', async () => {
        const harness = makeHarness();

        const result = await harness.ingestor.ingestGuest(makePack(), 'guest-2', jest.fn());

        expect(result.nbIngestedSessions).toBe(1);
        expect(harness.encryptor.encryptForSession.mock.calls.map((call) => call[0])).toEqual(['/pack/guest-2/s1.wav']);
    });

    it('rejects an unknown guest id', async () => {
        const harness = makeHarness();

        await expect(harness.ingestor.ingestGuest(makePack(), 'nobody', jest.fn())).rejects.toThrow(ScenarioException);
    });

    it('fails when no therapist is on file', async () => {
        const harness = makeHarness({ therapist: null });

        await expect(harness.ingestor.ingestAll(makePack(), jest.fn())).rejects.toThrow(ScenarioException);
        expect(harness.encryptor.encryptForSession).not.toHaveBeenCalled();
    });
});
