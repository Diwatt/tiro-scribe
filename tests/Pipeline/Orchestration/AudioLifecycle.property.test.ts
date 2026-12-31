/**
 * Audio lifecycle property test (Improvement.md lot 20): random event sequences
 * drive the real orchestration classes over one encounter and check the audio
 * rules after every event:
 * - R1: a persisted result is never erased when it cannot be recomputed.
 * - R2: the encrypted audio is never destroyed while a step still needs it.
 * - R3: once the audio steps completed, the audio is destroyed - even after a
 *   failed shred, the boot sweep closes it.
 * - R4: a crash resumes without loss or duplicate.
 *
 * The database is the test ORM; only the disk, the clock and the models are
 * simulated. A failing run prints the seed and the shrunk action list: replay
 * it by adding it to a plain test. Run a longer campaign with
 * `AUDIO_LIFECYCLE_RUNS=500 pnpm jest tests/Pipeline/Orchestration/AudioLifecycle.property.test.ts`.
 */

jest.mock('expo-file-system', () => {
    const actual = jest.requireActual('expo-file-system') as Record<string, unknown>;
    const state = { existing: new Set<string>() };

    class MockFile {
        public readonly uri: string;

        public constructor(uri: string) {
            this.uri = uri;
        }

        public get exists(): boolean {
            return state.existing.has(this.uri);
        }
    }

    return { ...actual, File: MockFile, __mockFileState: state };
});

jest.mock('secure-recorder', () => ({
    SecureRecorder: {
        destroy: jest.fn(),
        getRecordedFiles: jest.fn(),
    },
}));

import type { MikroORM } from '@mikro-orm/sql';
import * as FileSystem from 'expo-file-system';
import * as fc from 'fast-check';
import { type RecordedFile, SecureRecorder } from 'secure-recorder';
import { AppLogger } from '@/Core/AppLogger';
import { Container } from '@/Core/Container';
import { ENTITY_CLASSES } from '@/Entity';
import { Encounter } from '@/Entity/Encounter';
import { Therapist } from '@/Entity/Therapist';
import { EncounterStatus } from '@/Entity/Value/EncounterStatus';
import { CursorUnit } from '@/Entity/Value/CursorUnit';
import { QueueItemStatus } from '@/Entity/Value/QueueItemStatus';
import { StepKey } from '@/Entity/Value/StepKey';
import { QueueItem } from '@/Entity/QueueItem';
import { ModelUnavailableException, PipelineException, TiroScribeException } from '@/Exception';
import type { Clock } from '@/Pipeline/Clock';
import { ActiveRecordingTracker } from '@/Pipeline/DeviceState/ActiveRecordingTracker';
import { ModelCache } from '@/Pipeline/ModelLoading/ModelCache';
import type { ReservedModelCollection } from '@/Pipeline/ModelLoading/Value/ReservedModelCollection';
import { PipelineWorker } from '@/Pipeline/Orchestration/PipelineWorker';
import { StepGraph } from '@/Pipeline/Orchestration/StepGraph';
import { StepInvalidator } from '@/Pipeline/Orchestration/StepInvalidator';
import { StepQueue } from '@/Pipeline/Orchestration/StepQueue';
import { ProcessingProfile } from '@/Pipeline/Orchestration/Value/ProcessingProfile';
import { AbandonedAudioDestroyer } from '@/Pipeline/Recording/AbandonedAudioDestroyer';
import { AudioDestroyer } from '@/Pipeline/Recording/AudioDestroyer';
import { EncryptedAudioPresence } from '@/Pipeline/Recording/EncryptedAudioPresence';
import type { Step } from '@/Pipeline/Step';
import { Policy } from '@/Pipeline/Throttle/Pace/Policy';
import { StrainSlowdown } from '@/Pipeline/Throttle/Pace/StrainSlowdown';
import { Preference } from '@/Pipeline/Throttle/Pace/Value/Preference';
import { Reserver } from '@/Pipeline/Throttle/Resource/Reserver';
import type { ComputeTarget } from '@/Pipeline/Throttle/Value/ComputeTarget';
import { StepDemand } from '@/Pipeline/Throttle/Value/StepDemand';
import { EncounterRepository } from '@/Repository/EncounterRepository';
import { QueueItemRepository } from '@/Repository/QueueItemRepository';
import { TherapistRepository } from '@/Repository/TherapistRepository';
import { createTestOrm } from '../../helpers/mikroOrm';
import { FakeStep } from '../Step/StepTestHarness';
import { FakeDeviceStateReader, makeStepJobThrottlerParts, nominalState } from '../Throttle/ThrottleTestHarness';
import { type LifecycleAction, LifecycleActionKind } from './LifecycleAction';
import { LifecycleStepDefinition } from './LifecycleStepDefinition';
import { QuintTrace, type QuintTraceEvent, type QuintTraceExpectation } from './QuintTrace';

const AUDIO_PATH = '/audio/session.dat';
const AUDIO_URI = `file://${AUDIO_PATH}`;
/** Executions of the whole property: the default file stays under a minute. */
const DEFAULT_RUNS = 200;
const NB_RUNS = Number(process.env.AUDIO_LIFECYCLE_RUNS ?? DEFAULT_RUNS);

const mockFileState = (FileSystem as unknown as { __mockFileState: { existing: Set<string> } }).__mockFileState;

const makeLogger = (): AppLogger =>
    ({
        debug: jest.fn(),
        error: jest.fn(),
        info: jest.fn(),
        warn: jest.fn(),
        getChannel: jest.fn(() => ({ logEvent: jest.fn(), getFile: jest.fn() })),
    }) as unknown as AppLogger;

/** The process died between two writes: every write the dead process would issue fails. */
class SimulatedCrashException extends TiroScribeException {
    public constructor() {
        super('the process crashed between two writes', 'SIMULATED_CRASH');
    }
}

/** One injected job failure, consumed by the next job of its step. */
class SimulatedJobFailureException extends TiroScribeException {
    public constructor(step: StepKey) {
        super(`the job of ${step} failed`, 'SIMULATED_JOB_FAILURE');
    }
}

/** One injected shred failure: the native destroy throws once. */
class SimulatedShredFailureException extends TiroScribeException {
    public constructor() {
        super('the native shred failed', 'SIMULATED_SHRED_FAILURE');
    }
}

/** Raised by the property on the first broken rule, naming the event that broke it. */
class LifecycleViolationException extends TiroScribeException {
    public constructor(violation: string) {
        super(violation, 'LIFECYCLE_VIOLATION');
    }
}

/** Simulated clock: time moves only when a job or the throttle sleeps, and a sleep resolves at once. */
class VirtualClock implements Clock {
    private currentTimeMs = 0;

    public now(): number {
        return this.currentTimeMs;
    }

    public async sleep(durationMs: number): Promise<void> {
        this.currentTimeMs += durationMs;
    }
}

/** The models are simulated: no step of this graph demands one. */
class NoModelLoader {
    public async load(capability: string): Promise<unknown> {
        throw new ModelUnavailableException(`no simulated model for ${capability}`);
    }

    public async unload(): Promise<void> {}
}

/** What the steps persisted on disk, per step: the cursors written since the last clear. */
class OutputLedger {
    private readonly cursorsByStep = new Map<StepKey, Set<number>>();
    private readonly everProduced = new Set<StepKey>();

    public clear(step: StepKey): void {
        this.cursorsByStep.delete(step);
    }

    public cursorsOf(step: StepKey): readonly number[] {
        return [...(this.cursorsByStep.get(step) ?? [])].sort((first, second) => first - second);
    }

    public hasEverProduced(step: StepKey): boolean {
        return this.everProduced.has(step);
    }

    public hasOutput(step: StepKey): boolean {
        return (this.cursorsByStep.get(step)?.size ?? 0) > 0;
    }

    public produce(step: StepKey, cursor: number): void {
        const cursors = this.cursorsByStep.get(step) ?? new Set<number>();
        cursors.add(cursor);
        this.cursorsByStep.set(step, cursors);
        this.everProduced.add(step);
    }
}


class ModelVersionStamp {
    public constructor(
        public readonly modelVersion: string,
        public readonly supersededVersions: readonly string[] = [],
    ) {}
}

/** The fake step of the world: it writes output on the ledger, refuses an audio
 * job without its file (as the real steps do), and swallows an injected
 * single-job failure. */
class WorldStep extends FakeStep {
    private static readonly DEMAND = new StepDemand({
        capabilities: [],
        estimatedRamBytes: 0,
        canUseAccelerator: false,
    });

    public constructor(
        definition: LifecycleStepDefinition,
        stamp: ModelVersionStamp,
        private readonly world: LifecycleWorld,
    ) {
        super(
            definition.key,
            definition.dependsOn,
            CursorUnit.Ms,
            stamp.modelVersion,
            async (_encounterId, cursor) => world.isJobReady(definition.key, cursor),
            async () => world.ledger.hasOutput(definition.key),
            WorldStep.DEMAND,
        );
        this.isAudioRequired = definition.isAudioRequired;
        this.supersededVersions = stamp.supersededVersions;
    }

    public override async runJob(
        encounterId: string,
        cursor: number,
        _target: ComputeTarget,
        _models: ReservedModelCollection,
        _signal: AbortSignal,
    ): Promise<number> {
        this.nbRunCalls += 1;
        this.world.assertAudioReadable(this.key, this.isAudioRequired, encounterId);
        this.world.consumeJobFailure(this.key);
        this.world.ledger.produce(this.key, cursor);

        return cursor + 1;
    }

    public override async clearOutput(): Promise<void> {
        this.nbClearCalls += 1;
        this.world.ledger.clear(this.key);
    }
}

const LIFECYCLE_ACTIONS = [
    LifecycleActionKind.Run,
    LifecycleActionKind.FailJob,
    LifecycleActionKind.Pause,
    LifecycleActionKind.Resume,
    LifecycleActionKind.Crash,
    LifecycleActionKind.Restart,
    LifecycleActionKind.BumpVersion,
    LifecycleActionKind.FailDestroy,
] as const;


const lifecycleActionArbitrary: fc.Arbitrary<LifecycleAction> = fc.record({
    kind: fc.constantFrom(...LIFECYCLE_ACTIONS),
    step: fc.constantFrom(
        LifecycleStepDefinition.VAD.key,
        LifecycleStepDefinition.ASR.key,
        LifecycleStepDefinition.SUMMARY.key,
    ),
    crashAfter: fc.integer({ min: 0, max: 6 }),
});

const lifecycleSequenceArbitrary = fc.array(lifecycleActionArbitrary, { minLength: 1, maxLength: 16 });

/** One encounter, its audio file and the steps' outputs, driven through the
 * real orchestration classes by the random events. */
class LifecycleWorld {
    public readonly ledger = new OutputLedger();
    public readonly violations: string[] = [];

    private readonly versions = new Map<StepKey, ModelVersionStamp>();
    private readonly clock = new VirtualClock();
    private failedStepKey: StepKey | null = null;
    private failNextDestroy = false;
    private crashed = false;
    private crashAfterWrites: number | null = null;
    private stopAfterOneJob = false;
    private orm!: MikroORM;
    private encounterUuid = '';
    private graph!: StepGraph;
    private worker!: PipelineWorker;
    private queue!: StepQueue;
    private invalidator!: StepInvalidator;
    private queueItemRepository!: QueueItemRepository;
    private encounterRepository!: EncounterRepository;
    private therapistRepository!: TherapistRepository;
    private abandonedDestroyer!: AbandonedAudioDestroyer;

    public constructor(private readonly logger: AppLogger) {}

    public async setup(orm: MikroORM): Promise<void> {
        this.orm = orm;
        await orm.em.nativeDelete(QueueItem, {});
        await orm.em.nativeDelete(Encounter, {});
        await orm.em.nativeDelete(Therapist, {});
        orm.em.clear();
        const therapist = new Therapist({});
        orm.em.persist(therapist);
        const encounter = new Encounter({
            encryptedAudioPaths: [AUDIO_PATH],
            therapistId: therapist.uuid,
            languageTag: 'fr',
        });
        orm.em.persist(encounter);
        await orm.em.flush();
        this.encounterUuid = encounter.uuid;
        mockFileState.existing.clear();
        mockFileState.existing.add(AUDIO_URI);
        this.violations.length = 0;
        this.versions.clear();
        for (const definition of LifecycleStepDefinition.ALL) {
            this.versions.set(definition.key, new ModelVersionStamp('v1'));
        }
        this.failedStepKey = null;
        this.failNextDestroy = false;
        this.crashed = false;
        this.crashAfterWrites = null;
        this.build();
        await this.queue.ensureQueueForEncounter(encounter);
    }

    public async apply(action: LifecycleAction): Promise<void> {
        await this.applyAction(action, false);
    }

    /** Replays one Quint event: a model `run` event is one job, not a full
     * pass, so the worker stops right after the first persisted job. */
    public async applyQuintTrace(event: QuintTraceEvent): Promise<void> {
        await this.applyAction(event.toAction(), event.kind === LifecycleActionKind.Run);
        await this.assertMatchesExpectation(event.expectation);
    }

    public assertNoViolation(action: LifecycleAction): void {
        const [violation] = this.violations;
        if (violation !== undefined) {
            throw new LifecycleViolationException(`${violation} (after ${action.kind} on ${action.step})`);
        }
    }

    /** The end of the campaign: a clean restart, the queue runs to its end, and
     * R3 (the audio is destroyed) and R4 (every step completed, no loss, no
     * duplicate) must hold. */
    public async finish(): Promise<void> {
        this.failedStepKey = null;
        this.failNextDestroy = false;
        await this.restart();
        await this.runPass();
        await this.assertSafety();
        this.assertCompletion();
    }

    public isJobReady(key: StepKey, cursor: number): boolean {
        const definition = LifecycleStepDefinition.findByKey(key);

        return (
            cursor < definition.nbJobs &&
            definition.dependsOn.every((dependency) => this.ledger.hasOutput(dependency))
        );
    }

    public assertAudioReadable(step: StepKey, isAudioRequired: boolean, encounterUuid: string): void {
        if (isAudioRequired && !this.isAudioOnDisk()) {
            throw new PipelineException(`[${step}] the recording of ${encounterUuid} is gone`);
        }
    }

    public consumeJobFailure(step: StepKey): void {
        if (this.failedStepKey !== step) {
            return;
        }
        this.failedStepKey = null;
        throw new SimulatedJobFailureException(step);
    }

    /** The native shred: removes the file from the simulated disk, or fails the
     * single armed time. A shred while an audio step still needs the recording
     * breaks R2. */
    public async simulateShred(path: string): Promise<void> {
        if (this.failNextDestroy) {
            this.failNextDestroy = false;
            throw new SimulatedShredFailureException();
        }
        const items = await this.queueItemRepository.findByEncounter(this.encounterUuid);
        if (!this.graph.isAudioConsumed(items)) {
            this.violations.push(`R2: shred of ${path} while an audio step still needs it`);
        }
        mockFileState.existing.delete(LifecycleWorld.toUri(path));
    }

    public getRecordedFiles(): readonly RecordedFile[] {
        return [...mockFileState.existing].map(
            (uri) => ({ path: LifecycleWorld.toPath(uri), sizeBytes: 1 }) as RecordedFile,
        );
    }

    private static toUri(path: string): string {
        return path.startsWith('file://') ? path : `file://${path}`;
    }

    private static toPath(uri: string): string {
        return uri.startsWith('file://') ? uri.slice('file://'.length) : uri;
    }

    private isAudioOnDisk(): boolean {
        return mockFileState.existing.has(AUDIO_URI);
    }

    private async applyAction(action: LifecycleAction, isSingleJobRun: boolean): Promise<void> {
        if (this.crashed) {
            if (action.kind === LifecycleActionKind.Restart) {
                await this.restart();
            }
        } else if (isSingleJobRun) {
            await this.runOneJob();
        } else {
            await this.applyRunningAction(action);
        }
        await this.assertSafety();
    }

    private async runOneJob(): Promise<void> {
        this.stopAfterOneJob = true;
        try {
            await this.runPass();
        } finally {
            this.stopAfterOneJob = false;
            this.worker.resume();
        }
    }

    private async applyRunningAction(action: LifecycleAction): Promise<void> {
        switch (action.kind) {
            case LifecycleActionKind.Run:
                await this.runPass();
                break;
            case LifecycleActionKind.FailJob:
                this.failedStepKey = action.step;
                break;
            case LifecycleActionKind.Pause:
                this.worker.requestStop();
                break;
            case LifecycleActionKind.Resume:
                this.worker.resume();
                break;
            case LifecycleActionKind.Crash:
                this.crashAfterWrites = action.crashAfter;
                await this.runPass();
                break;
            case LifecycleActionKind.Restart:
                await this.restart();
                break;
            case LifecycleActionKind.BumpVersion:
                this.bumpVersion(action.step);
                await this.restart();
                break;
            case LifecycleActionKind.FailDestroy:
                this.failNextDestroy = true;
                break;
        }
        this.crashAfterWrites = null;
    }

    private async runPass(): Promise<void> {
        if (this.crashed) {
            return;
        }
        try {
            await this.worker.processPending();
        } catch (error: unknown) {
            if (!this.crashed) {
                throw error;
            }
        }
    }

    private bumpVersion(step: StepKey): void {
        const current = this.versions.get(step) ?? new ModelVersionStamp('v1');
        const nextNumber = Number(current.modelVersion.replace('v', '')) + 1;

        this.versions.set(
            step,
            new ModelVersionStamp(`v${nextNumber}`, [...current.supersededVersions, current.modelVersion]),
        );
    }

    /** A fresh process over the same database: an app update or a restart. The
     * boot pass creates the missing items, invalidates the outdated stamps and
     * sweeps the abandoned audio, like PipelineBootstrapper does. */
    private async restart(): Promise<void> {
        this.orm.em.clear();
        this.crashed = false;
        this.crashAfterWrites = null;
        this.build();
        await this.queue.ensureQueueForEveryEncounter();
        await this.invalidator.invalidateOutdatedSteps();
        await this.abandonedDestroyer.destroy();
    }

    private build(): void {
        const stampOf = (key: StepKey): ModelVersionStamp =>
            this.versions.get(key) ?? new ModelVersionStamp('v1');
        const steps: readonly Step[] = LifecycleStepDefinition.ALL.map(
            (definition) => new WorldStep(definition, stampOf(definition.key), this),
        );
        this.graph = new StepGraph(steps);
        this.queueItemRepository = this.guardWrites(
            this.orm.em.getRepository(QueueItem) as unknown as QueueItemRepository,
            ['delete', 'persist', 'persistMany'],
        );
        this.encounterRepository = this.guardWrites(
            this.orm.em.getRepository(Encounter) as unknown as EncounterRepository,
            ['delete', 'markAsCompleted', 'persist', 'persistMany'],
        );
        this.therapistRepository = this.orm.em.getRepository(Therapist) as unknown as TherapistRepository;
        this.queue = new StepQueue(
            this.graph,
            this.queueItemRepository,
            this.encounterRepository,
            this.therapistRepository,
            ProcessingProfile.default(),
        );
        this.invalidator = new StepInvalidator(
            this.graph,
            this.queueItemRepository,
            this.encounterRepository,
            new EncryptedAudioPresence(this.logger, this.graph),
            this.logger,
        );
        const throttleParts = makeStepJobThrottlerParts(
            new FakeDeviceStateReader(nominalState()),
            new Policy(new Preference(false), new StrainSlowdown()),
            this.clock,
            new Reserver(new ModelCache(new NoModelLoader()), async () => false),
            this.logger,
        );
        const audioDestroyer = new AudioDestroyer(this.queueItemRepository, this.encounterRepository, this.graph, this.logger);
        this.abandonedDestroyer = new AbandonedAudioDestroyer(
            this.encounterRepository,
            this.queueItemRepository,
            this.therapistRepository,
            new ActiveRecordingTracker(),
            this.graph,
            this.logger,
        );
        this.worker = new PipelineWorker(
            this.graph,
            this.queueItemRepository,
            this.encounterRepository,
            throttleParts.stepJobThrottler,
            this.clock,
            this.logger,
            audioDestroyer,
        );
    }

    /** Wraps the write methods of a repository: the k-th write after the armed
     * count throws instead, as a process killed between two writes would. A
     * dead process keeps refusing every write until the restart. */
    private guardWrites<T extends object>(repository: T, writeMethods: readonly string[]): T {
        const writes = new Set(writeMethods);

        return new Proxy(repository, {
            get: (target: T, property: string | symbol): unknown => {
                const value = Reflect.get(target, property, target) as unknown;
                if (typeof value !== 'function') {
                    return value;
                }
                const call = value as (...callArgs: unknown[]) => unknown;
                if (!writes.has(String(property))) {
                    return call.bind(target);
                }

                return (...callArgs: unknown[]): unknown => {
                    this.throwOnCrashPoint();
                    const result = call.apply(target, callArgs);
                    this.afterRepositoryWrite(String(property), callArgs);
                    return result;
                };
            },
        });
    }

    private afterRepositoryWrite(repositoryProperty: string, callArgs: readonly unknown[]): void {
        if (!this.stopAfterOneJob || repositoryProperty !== 'persist') {
            return;
        }
        const [item] = callArgs;
        if (!(item instanceof QueueItem)) {
            return;
        }
        const status = item.getStatus();
        if (status === QueueItemStatus.Pending || status === QueueItemStatus.Completed) {
            this.worker.requestStop();
        }
    }

    private throwOnCrashPoint(): void {
        if (this.crashed) {
            throw new SimulatedCrashException();
        }
        if (this.crashAfterWrites === null) {
            return;
        }
        if (this.crashAfterWrites > 0) {
            this.crashAfterWrites -= 1;

            return;
        }
        this.crashAfterWrites = null;
        this.crashed = true;
        throw new SimulatedCrashException();
    }

    /** R1 and R2 over the persisted state, read from the database (never from a
     * dirty identity map left by a crash). */
    private async assertSafety(): Promise<void> {
        this.orm.em.clear();
        const items = await this.queueItemRepository.findByEncounter(this.encounterUuid);
        for (const definition of LifecycleStepDefinition.ALL) {
            if (!this.ledger.hasEverProduced(definition.key)) {
                continue;
            }
            if (this.ledger.hasOutput(definition.key)) {
                continue;
            }
            if (this.canRecompute(definition.key)) {
                continue;
            }
            this.violations.push(`R1: the output of ${definition.key} was erased and cannot be recomputed`);
        }
        if (this.isAudioOnDisk()) {
            return;
        }
        for (const definition of LifecycleStepDefinition.ALL) {
            if (!definition.isAudioRequired || this.isStepCompleted(items, definition.key)) {
                continue;
            }
            this.violations.push(`R2: the audio is destroyed while ${definition.key} has not completed`);
        }
    }

    private async assertMatchesExpectation(expectation: QuintTraceExpectation): Promise<void> {
        this.orm.em.clear();
        const items = await this.queueItemRepository.findByEncounter(this.encounterUuid);
        for (const definition of LifecycleStepDefinition.ALL) {
            const item = items.find((candidate) => candidate.getStep() === definition.key);
            const cursor = item?.getProcessingOffset() ?? 0;
            const isCompleted = item?.getStatus() === QueueItemStatus.Completed;
            if (expectation.cursors.get(definition.key) !== cursor) {
                this.violations.push(`Quint trace: cursor of ${definition.modelName} is ${cursor}`);
            }
            if (expectation.hasOutput.get(definition.key) !== this.ledger.hasOutput(definition.key)) {
                this.violations.push(`Quint trace: output presence of ${definition.modelName} diverges`);
            }
            if (expectation.isCompleted.get(definition.key) !== isCompleted) {
                this.violations.push(`Quint trace: completion of ${definition.modelName} diverges`);
            }
        }
        if (expectation.isAudioOnDisk !== this.isAudioOnDisk()) {
            this.violations.push('Quint trace: audio-on-disk state diverges');
        }
    }

    private canRecompute(key: StepKey): boolean {
        const definition = LifecycleStepDefinition.findByKey(key);
        if (definition.isAudioRequired) {
            return this.isAudioOnDisk();
        }

        return definition.dependsOn.every(
            (dependency) => this.ledger.hasOutput(dependency) || this.canRecompute(dependency),
        );
    }

    private isStepCompleted(items: readonly QueueItem[], key: StepKey): boolean {
        return items.find((candidate) => candidate.getStep() === key)?.getStatus() === QueueItemStatus.Completed;
    }

    private assertCompletion(): void {
        this.orm.em.clear();
        if (this.isAudioOnDisk()) {
            throw new LifecycleViolationException('R3: the audio is still on disk after a clean restart and a full pass');
        }
        const completed = LifecycleStepDefinition.ALL.every((definition) => {
            const cursors = this.ledger.cursorsOf(definition.key);
            const expected = Array.from({ length: definition.nbJobs }, (_unused, index) => index);

            return this.ledger.hasOutput(definition.key) && JSON.stringify(cursors) === JSON.stringify(expected);
        });
        if (!completed) {
            throw new LifecycleViolationException('R4: a step lost or duplicated work after the restart');
        }
    }
}

describe('Audio lifecycle property', () => {
    let orm: MikroORM;
    let currentWorld: LifecycleWorld | null = null;

    beforeAll(async () => {
        orm = await createTestOrm(ENTITY_CLASSES);
        Container.register(AppLogger, () => makeLogger(), true);
        (SecureRecorder.destroy as jest.Mock).mockImplementation(async (path: string): Promise<void> => {
            if (currentWorld !== null) {
                await currentWorld.simulateShred(path);
            }
        });
        (SecureRecorder.getRecordedFiles as jest.Mock).mockImplementation(async (): Promise<readonly RecordedFile[]> => {
            return currentWorld === null ? [] : currentWorld.getRecordedFiles();
        });
    });

    afterAll(async () => {
        currentWorld = null;
        await orm.close(true);
    });

    const replay = async (actions: readonly LifecycleAction[]): Promise<void> => {
        const world = new LifecycleWorld(makeLogger());
        currentWorld = world;
        await world.setup(orm);
        for (const action of actions) {
            await world.apply(action);
            world.assertNoViolation(action);
        }
        await world.finish();
    };

    it('keeps R1 and R2 through any event sequence, then finishes R3 and R4', async () => {
        await fc.assert(
            fc.asyncProperty(lifecycleSequenceArbitrary, async (actions: readonly LifecycleAction[]): Promise<void> => {
                await replay(actions);
            }),
            { numRuns: NB_RUNS },
        );
    }, 60_000);

    it('keeps the vad result a version change replays once the audio is destroyed (seed 474632937)', async () => {
        await replay([
            { kind: LifecycleActionKind.Run, step: StepKey.Vad, crashAfter: 0 },
            { kind: LifecycleActionKind.BumpVersion, step: StepKey.Vad, crashAfter: 0 },
        ]);
    });

    // Quint counter-example (stuttering after a failed shred): the next boot destroys the audio,
    // so the code holds and only the model's fairness assumption is defeated by the stutter.
    it('destroys the audio on the next boot after a failed shred', async () => {
        await replay([
            { kind: LifecycleActionKind.Run, step: StepKey.Vad, crashAfter: 0 },
            { kind: LifecycleActionKind.Run, step: StepKey.Vad, crashAfter: 0 },
            { kind: LifecycleActionKind.Run, step: StepKey.Asr, crashAfter: 0 },
            { kind: LifecycleActionKind.Run, step: StepKey.EncounterSummary, crashAfter: 0 },
            { kind: LifecycleActionKind.FailDestroy, step: StepKey.Asr, crashAfter: 0 },
            { kind: LifecycleActionKind.Run, step: StepKey.Asr, crashAfter: 0 },
        ]);
    });

    describe('Quint trace replay', () => {
        for (const trace of QuintTrace.loadAll()) {
            it(`replays ${trace.scenario} and holds R1 to R4`, async () => {
                const world = new LifecycleWorld(makeLogger());
                currentWorld = world;
                await world.setup(orm);
                for (const event of trace.events) {
                    await world.applyQuintTrace(event);
                    world.assertNoViolation(event.toAction());
                }
                await world.finish();
            });
        }
    });
});
