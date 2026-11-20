/**
 * PipelineRunner tests: the dev runner drives the shared PipelineLifecycle -
 * wake with the encounter, then whenIdle - and never opens its own drain, so
 * a dev run can never run a second loop over the app's one.
 */

import type { AppLogger } from '@/Core/AppLogger';
import { PipelineRunner } from '@/DevConsole/State/PipelineRunner';
import type { Encounter } from '@/Entity/Encounter';
import type { Therapist } from '@/Entity/Therapist';
import type { PipelineLifecycle } from '@/Pipeline';
import type { AsrWindowRepository } from '@/Repository/AsrWindowRepository';
import type { EncounterRepository } from '@/Repository/EncounterRepository';
import type { SpokenPhraseRepository } from '@/Repository/SpokenPhraseRepository';
import type { TherapistRepository } from '@/Repository/TherapistRepository';

const makeLogger = (): AppLogger =>
    ({ debug: jest.fn(), error: jest.fn(), info: jest.fn(), warn: jest.fn() } as unknown as AppLogger);

describe('PipelineRunner', () => {
    it('drains through the lifecycle: wake with the encounter then whenIdle', async () => {
        const therapist = { getUuid: (): string => 'therapist-1' } as Therapist;
        const encounter = { getUuid: (): string => 'encounter-1' } as Encounter;
        const callOrder: string[] = [];
        const lifecycle = {
            wake: jest.fn(async (encounterUuid: string): Promise<void> => {
                callOrder.push('wake');
                expect(encounterUuid).toBe('encounter-1');
            }),
            whenIdle: jest.fn(async (): Promise<void> => {
                callOrder.push('whenIdle');
            }),
            getNbUnitsOfLastDrain: jest.fn((): number => 7),
        } as unknown as PipelineLifecycle;

        const runner = new PipelineRunner(
            { findOrCreateForRecording: jest.fn(async (): Promise<Encounter> => encounter) } as unknown as EncounterRepository,
            { findCurrent: jest.fn(async (): Promise<Therapist | null> => therapist) } as unknown as TherapistRepository,
            { findByEncounter: jest.fn(async (): Promise<unknown[]> => []) } as unknown as SpokenPhraseRepository,
            { findByEncounter: jest.fn(async (): Promise<unknown[]> => []) } as unknown as AsrWindowRepository,
            lifecycle,
            makeLogger(),
        );

        await runner.run('/audio/session.dat');

        expect(callOrder).toEqual(['wake', 'whenIdle']);
        expect(runner.state$.get().status).toBe('done');
        expect(runner.state$.get().nbUnits).toBe(7);
        expect(runner.state$.get().isLoading).toBe(false);
    });

    it('reports the failure and leaves the lifecycle out when the encounter fails to resolve', async () => {
        const lifecycle = {
            wake: jest.fn(async (): Promise<void> => {}),
            whenIdle: jest.fn(async (): Promise<void> => {}),
        } as unknown as PipelineLifecycle;

        const runner = new PipelineRunner(
            { findOrCreateForRecording: jest.fn(async (): Promise<Encounter> => { throw new Error('no encounter'); }) } as unknown as EncounterRepository,
            { findCurrent: jest.fn(async (): Promise<Therapist | null> => null) } as unknown as TherapistRepository,
            { findByEncounter: jest.fn() } as unknown as SpokenPhraseRepository,
            { findByEncounter: jest.fn() } as unknown as AsrWindowRepository,
            lifecycle,
            makeLogger(),
        );

        await runner.run('/audio/session.dat');

        expect(lifecycle.wake).not.toHaveBeenCalled();
        expect(runner.state$.get().status).toBe('failed');
    });
});
