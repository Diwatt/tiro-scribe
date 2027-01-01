import { observable } from '@legendapp/state';
import { AppLogger } from '@/Core/AppLogger';
import { Container } from '@/Core/Container';
import type { Encounter } from '@/Entity/Encounter';
import type { StepKey } from '@/Entity/Value/StepKey';
import { ErrorMessage } from '@/Exception';
import { EncounterRepository } from '@/Repository/EncounterRepository';
import { QueueItemRepository } from '@/Repository/QueueItemRepository';
import { StepGraph } from '@/Pipeline';
import { StepByStepRunner } from '../StepRun/StepByStepRunner';
import { StepRunEncounterOption, StepRunEncounter, StepRunReading } from '../Value/StepRunReading';

/** ViewModel of the Pipeline tab: lists encounters and their step rows, runs
 * one step at a time through the runner and shows its result in place. */
export class StepRunState {
    public readonly state$ = observable(new StepRunReading());

    private encountersByUuid = new Map<string, Encounter>();
    private runningStepKey: StepKey | null = null;

    public constructor(
        private readonly runner: StepByStepRunner,
        private readonly graph: StepGraph,
        private readonly encounterRepository: EncounterRepository,
        private readonly queueItemRepository: QueueItemRepository,
        private readonly logger: AppLogger,
    ) {}

    public async load(): Promise<void> {
        const encounters = await this.encounterRepository.listAll();
        this.encountersByUuid = new Map(encounters.map((encounter) => [encounter.getUuid(), encounter] as const));
        const options = encounters.map(
            (encounter) =>
                new StepRunEncounterOption(
                    encounter.getUuid(),
                    `${encounter.getUuid().slice(0, 8)} · ${Math.round(encounter.getTotalDuration() / 1000)}s`,
                    encounter.getStatus(),
                ),
        );
        const latest = await this.encounterRepository.findLatest();
        const selectedUuid = latest?.getUuid() ?? options[0]?.uuid ?? null;
        this.state$.assign({ encounters: options, selectedEncounterUuid: selectedUuid });
        await this.refreshRows();
    }

    public async selectEncounter(uuid: string): Promise<void> {
        this.state$.selectedEncounterUuid.set(uuid);
        await this.refreshRows();
    }

    public async runStep(stepKey: StepKey): Promise<void> {
        if (this.state$.isRunning.get()) {
            return;
        }
        // Claim the run synchronously, before any await: taps queued while an
        // ASR decode saturates the JS thread must not slip past the guard.
        this.state$.isRunning.set(true);
        this.runningStepKey = stepKey;
        this.replaceRow(
            stepKey,
            (row) => new StepRunEncounter(row.stepKey, row.status, row.summary, null, true),
        );
        const encounter = await this.resolveSelectedEncounter();
        if (encounter === undefined) {
            const message = 'No encounter selected: seed or record one first';
            this.logger.error('[StepRunState] step run without an encounter', { stepKey });
            this.runningStepKey = null;
            this.state$.isRunning.set(false);
            this.replaceRow(
                stepKey,
                (row) => new StepRunEncounter(row.stepKey, row.status, row.summary, message, false),
            );

            return;
        }
        try {
            const result = await this.runner.runStep(encounter, stepKey);
            this.replaceRow(
                stepKey,
                (row) => new StepRunEncounter(row.stepKey, row.status, result.summary, null, false),
            );
            this.state$.isPipelineHalted.set(true);
        } catch (error) {
            const message = ErrorMessage.describe(error);
            this.logger.error('[StepRunState] step run failed', { stepKey, message });
            this.replaceRow(
                stepKey,
                (row) => new StepRunEncounter(row.stepKey, row.status, row.summary, message, false),
            );
            if (!message.includes('A scenario is running')) {
                this.state$.isPipelineHalted.set(true);
            }
        } finally {
            this.runningStepKey = null;
            this.state$.isRunning.set(false);
            await this.refreshRows();
        }
    }

    public resumePipeline(): void {
        if (this.state$.isRunning.get()) {
            return;
        }
        this.runner.resumePipeline();
        this.state$.isPipelineHalted.set(false);
    }

    private async refreshRows(): Promise<void> {
        const selectedUuid = this.state$.selectedEncounterUuid.get();
        const items = selectedUuid === null ? [] : await this.queueItemRepository.findByEncounter(selectedUuid);
        const statusByStep = new Map(items.map((item) => [item.getStep(), item.getStatus()] as const));
        const previousByStep = new Map(this.state$.rows.get().map((row) => [row.stepKey, row] as const));
        const rows = StepByStepRunner.getStepKeys(this.graph).map((stepKey) => {
            const previous = previousByStep.get(stepKey);

            return new StepRunEncounter(
                stepKey,
                statusByStep.get(stepKey) ?? null,
                previous?.summary ?? null,
                previous?.error ?? null,
                // Synchronous source of truth: the observable row can still read stale here.
                this.runningStepKey === stepKey,
            );
        });
        this.state$.rows.set(rows);
    }

    /** The selected encounter from the load cache, refreshed once when the
     * cache misses (an encounter seeded after the tab mounted). */
    private async resolveSelectedEncounter(): Promise<Encounter | undefined> {
        const selectedUuid = this.state$.selectedEncounterUuid.get();
        const cached = selectedUuid === null ? undefined : this.encountersByUuid.get(selectedUuid);
        if (cached !== undefined) {
            return cached;
        }
        await this.load();
        const refreshedUuid = this.state$.selectedEncounterUuid.get();

        return refreshedUuid === null ? undefined : this.encountersByUuid.get(refreshedUuid);
    }

    private replaceRow(stepKey: StepKey, update: (row: StepRunEncounter) => StepRunEncounter): void {
        this.state$.rows.set(
            this.state$.rows.get().map((row) => (row.stepKey === stepKey ? update(row) : row)),
        );
    }
}

Container.register(
    StepRunState,
    () =>
        new StepRunState(
            Container.get(StepByStepRunner),
            Container.get(StepGraph),
            Container.get(EncounterRepository),
            Container.get(QueueItemRepository),
            Container.get(AppLogger),
        ),
);
