/**
 * PipelineRunner tests: the dev runner drives the shared PipelineLifecycle -
 * subscribe to the drain-finished events, processNewEncounter with the encounter, then
 * whenIdle - and never opens its own drain, so a dev run can never run a
 * second loop over the app's one. The events carry the unit count.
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
    it('drains through the lifecycle: subscribe, processNewEncounter with the encounter then whenIdle', async () => {
        const therapist = { getUuid: (): string => 'therapist-1' } as Therapist;
        const encounter = { getUuid: (): string => 'encounter-1' } as Encounter;
        const callOrder: string[] = [];
        const drainListeners: Array<(nbUnits: number) => void> = [];
        const lifecycle = {
            onDrainFinished: jest.fn((listener: (nbUnits: number) => void): (() => void) => {
                callOrder.push('subscribe');
                drainListeners.push(listener);

                return () => {
                    drainListeners.splice(drainListeners.indexOf(listener), 1);
                };
            }),
            processNewEncounter: jest.fn((encounterUuid: string): void => {
                callOrder.push('processNewEncounter');
                expect(encounterUuid).toBe('encounter-1');
            }),
            whenIdle: jest.fn(async (): Promise<void> => {
                callOrder.push('whenIdle');
                for (const listener of drainListeners) {
                    listener(7);
                }
            }),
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

        expect(callOrder).toEqual(['subscribe', 'processNewEncounter', 'whenIdle']);
        expect(runner.state$.get().status).toBe('done');
        expect(runner.state$.get().nbUnits).toBe(7);
        expect(runner.state$.get().isLoading).toBe(false);
        expect(drainListeners.length).toBe(0); // unsubscribed once drained
    });

    it('reports the failure and leaves the lifecycle out when the encounter fails to resolve', async () => {
        const lifecycle = {
            processNewEncounter: jest.fn((): void => {}),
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

        expect(lifecycle.processNewEncounter).not.toHaveBeenCalled();
        expect(runner.state$.get().status).toBe('failed');
    });
});
