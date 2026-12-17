import { observable } from '@legendapp/state';
import { AppLogger } from '@/Core/AppLogger';
import { Container } from '@/Core/Container';
import type { Encounter } from '@/Entity/Encounter';
import type { StepKey } from '@/Entity/StepKey';
import { ErrorMessage } from '@/Exception';
import { EncounterRepository } from '@/Repository/EncounterRepository';
import { QueueItemRepository } from '@/Repository/QueueItemRepository';
import { StepGraph } from '@/Pipeline';
import { StepByStepRunner } from '../StepRun/StepByStepRunner';
import { StepRunEncounterOption, StepRunRow, StepRunSnapshot } from '../Value/StepRunSnapshot';

/** ViewModel of the Pipeline tab: lists encounters and their step rows, runs
 * one step at a time through the runner and shows its result in place. */
export class StepRunState {
    public readonly state$ = observable(new StepRunSnapshot());

    private encountersByUuid = new Map<string, Encounter>();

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
        const selectedUuid = this.state$.selectedEncounterUuid.get();
        const encounter = selectedUuid === null ? undefined : this.encountersByUuid.get(selectedUuid);
        if (encounter === undefined || this.state$.isRunning.get()) {
            return;
        }
        this.replaceRow(
            stepKey,
            (row) => new StepRunRow(row.stepKey, row.status, row.summary, null, true),
        );
        this.state$.isRunning.set(true);
        try {
            const result = await this.runner.runStep(encounter, stepKey);
            this.replaceRow(
                stepKey,
                (row) => new StepRunRow(row.stepKey, row.status, result.summary, null, false),
            );
            this.state$.isPipelineHalted.set(true);
        } catch (error) {
            const message = ErrorMessage.describe(error);
            this.logger.error('[StepRunState] step run failed', { stepKey, message });
            this.replaceRow(
                stepKey,
                (row) => new StepRunRow(row.stepKey, row.status, row.summary, message, false),
            );
            if (!message.includes('A scenario is running')) {
                this.state$.isPipelineHalted.set(true);
            }
        } finally {
            this.state$.isRunning.set(false);
            await this.refreshRows();
        }
    }

    public resumePipeline(): void {
        this.runner.resumePipeline();
        this.state$.isPipelineHalted.set(false);
    }

    private async refreshRows(): Promise<void> {
        const selectedUuid = this.state$.selectedEncounterUuid.get();
        const items = selectedUuid === null ? [] : await this.queueItemRepository.findByEncounter(selectedUuid);
        const statusByStep = new Map(items.map((item) => [item.getStep(), item.getStatus()] as const));
        const previousByStep = new Map(this.state$.rows.get().map((row) => [row.stepKey, row] as const));
        const rows = StepByStepRunner.getStepKeysOf(this.graph).map((stepKey) => {
            const previous = previousByStep.get(stepKey);

            return new StepRunRow(
                stepKey,
                statusByStep.get(stepKey) ?? null,
                previous?.summary ?? null,
                previous?.error ?? null,
                previous?.isRunning ?? false,
            );
        });
        this.state$.rows.set(rows);
    }

    private replaceRow(stepKey: StepKey, update: (row: StepRunRow) => StepRunRow): void {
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
