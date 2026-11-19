/**
 * The duty-cycle loop (docs/plan-pipeline-live-differe.md § 4): Paused stops
 * the loop before any unit, a Gentle unit of 20 s pauses 20 s (the required
 * fake-clock test), the now mode skips the budget but respects the now rules,
 * and a stop request ends the loop after the running unit. One counting step,
 * one fake clock: no real model, no real time.
 */

import { ENTITY_CLASSES } from '@/Entity';
import { CursorUnit } from '@/Entity/CursorUnit';
import { Encounter } from '@/Entity/Encounter';
import { QueueItem } from '@/Entity/QueueItem';
import { StepKey } from '@/Entity/StepKey';
import { Therapist } from '@/Entity/Therapist';
import type { AppLogger } from '@/Core/AppLogger';
import type { EncounterRepository } from '@/Repository/EncounterRepository';
import type { QueueItemRepository } from '@/Repository/QueueItemRepository';
import { DefaultBudgetPreferences, StepGraph, StepQueue, StepScheduler, BudgetPolicy } from '@/Pipeline';
import type { Step } from '@/Pipeline/Step';
import { StepResult } from '@/Pipeline/Step/StepResult';
import { DeviceSignalSnapshot } from '@/Pipeline/ComputeBudget/DeviceSignalSnapshot';
import { ThermalStatus } from '@/Pipeline/ComputeBudget/ThermalStatus';
import type { MikroORM } from '@mikro-orm/sql';
import { createTestOrm } from '../../helpers/mikroOrm';
import { FakeBudgetClock, FakeDeviceSignals, nominalSnapshot, roomyMemory } from './ComputeBudgetTestHarness';

const makeLogger = (): AppLogger => ({ debug: jest.fn(), error: jest.fn(), info: jest.fn(), warn: jest.fn() } as unknown as AppLogger);

const lightSnapshot = (): DeviceSignalSnapshot => {
    return DeviceSignalSnapshot.create(ThermalStatus.Light, null, false, true, false, roomyMemory());
};

const severeSnapshot = (): DeviceSignalSnapshot => {
    return DeviceSignalSnapshot.create(ThermalStatus.Severe, null, false, true, false, roomyMemory());
};

/** A step of nbUnits units of unitDurationMs each: every run advances the fake
 * clock by one unit duration. */
class CountingStep implements Step {
    public nbRuns = 0;

    public readonly key = StepKey.Vad;
    public readonly dependsOn: readonly StepKey[] = [];
    public readonly cursorUnit = CursorUnit.Ms;
    public readonly modelVersion = 'test@1';
    public readonly isCoveredByExistingTranscription = false;

    public onUnitDone: (() => void) | null = null;

    public constructor(
        private readonly nbUnits: number,
        private readonly unitDurationMs: number,
        private readonly clock: FakeBudgetClock,
    ) {}

    public async hasPersistedOutput(): Promise<boolean> {
        return false;
    }

    public async isUnitReady(_encounterId: string, fromOffset: number): Promise<boolean> {
        return fromOffset < this.nbUnits;
    }

    public async run(_encounter: Encounter, queueItem: QueueItem, fromOffset: number): Promise<StepResult> {
        this.nbRuns += 1;
        this.clock.advance(this.unitDurationMs);
        const newOffset = fromOffset + 1;
        queueItem.setProcessingOffset(newOffset);
        this.onUnitDone?.();

        return StepResult.create(newOffset, newOffset >= this.nbUnits);
    }

    public async clearOutput(): Promise<void> {}
}

describe('SchedulerDutyCycle', () => {
    let orm: InstanceType<typeof MikroORM>;
    let queueItemRepository: QueueItemRepository;
    let encounterRepository: EncounterRepository;
    let encounter: Encounter;
    let clock: FakeBudgetClock;
    let signals: FakeDeviceSignals;

    const buildScheduler = (step: Step): StepScheduler => {
        const graph = new StepGraph([step]);

        return new StepScheduler(
            graph,
            queueItemRepository,
            encounterRepository,
            makeLogger(),
            signals,
            new BudgetPolicy(new DefaultBudgetPreferences()),
            clock,
        );
    };

    const seedQueue = async (step: Step): Promise<void> => {
        await new StepQueue(new StepGraph([step]), queueItemRepository, encounterRepository).ensureQueueForEncounter(encounter);
        await orm.em.flush();
    };

    beforeEach(async () => {
        orm = await createTestOrm(ENTITY_CLASSES);
        clock = new FakeBudgetClock();
        signals = new FakeDeviceSignals(nominalSnapshot());
        const em = orm.em;
        const therapist = new Therapist({});
        await em.persist(therapist);
        encounter = new Encounter({ encryptedAudioPaths: ['/audio/session.dat'], therapistId: therapist.uuid, languageTag: 'fr' });
        await em.persist(encounter);
        await em.flush();

        queueItemRepository = em.getRepository(QueueItem) as unknown as QueueItemRepository;
        encounterRepository = em.getRepository(Encounter) as unknown as EncounterRepository;
    });

    afterEach(async () => {
        await orm.close(true);
    });

    it('a Gentle 20 s unit pauses 20 s (the required fake-clock test)', async () => {
        const step = new CountingStep(2, 20000, clock);
        await seedQueue(step);
        signals.setSnapshot(lightSnapshot());
        const scheduler = buildScheduler(step);

        const nbUnits = await scheduler.runAllProcessable();

        expect(nbUnits).toBe(2);
        expect(step.nbRuns).toBe(2);
        expect(clock.pauses).toEqual([20000, 20000]);
    });

    it('a Paused regime stops the loop before any unit', async () => {
        const step = new CountingStep(3, 1000, clock);
        await seedQueue(step);
        signals.setSnapshot(severeSnapshot());
        const scheduler = buildScheduler(step);

        const nbUnits = await scheduler.runAllProcessable();

        expect(nbUnits).toBe(0);
        expect(step.nbRuns).toBe(0);
        expect(clock.pauses).toEqual([]);
    });

    it('the now mode skips the budget but refuses a Severe-or-worse snapshot', async () => {
        const step = new CountingStep(2, 20000, clock);
        await seedQueue(step);
        signals.setSnapshot(severeSnapshot());
        const scheduler = buildScheduler(step);

        const nbUnits = await scheduler.runAllProcessableNow();

        expect(nbUnits).toBe(0);
        expect(step.nbRuns).toBe(0);
    });

    it('the now mode runs at full speed without pauses when allowed', async () => {
        const step = new CountingStep(2, 20000, clock);
        await seedQueue(step);
        const scheduler = buildScheduler(step);

        const nbUnits = await scheduler.runAllProcessableNow();

        expect(nbUnits).toBe(2);
        expect(step.nbRuns).toBe(2);
        expect(clock.pauses).toEqual([]);
    });

    it('a stop request ends the loop after the running unit', async () => {
        const step = new CountingStep(5, 1000, clock);
        await seedQueue(step);
        const scheduler = buildScheduler(step);
        step.onUnitDone = () => scheduler.requestStop();

        const nbUnits = await scheduler.runAllProcessable();

        expect(nbUnits).toBe(1);
        expect(step.nbRuns).toBe(1);
        expect(clock.pauses).toEqual([100]); // nominal: the Normal regime pauses 10 % of the 1 s unit
    });
});
