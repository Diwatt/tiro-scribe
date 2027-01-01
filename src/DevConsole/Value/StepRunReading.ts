import type { QueueItemStatus } from '@/Entity/Value/QueueItemStatus';
import type { StepKey } from '@/Entity/Value/StepKey';

/** One selectable encounter in the Pipeline tab. */
export class StepRunEncounterOption {
    public constructor(
        public readonly uuid: string,
        public readonly label: string,
        public readonly status: string,
    ) {}
}

/** One pipeline step row: its queue status and the last run's outcome. */
export class StepRunEncounter {
    public constructor(
        public readonly stepKey: StepKey,
        public readonly status: QueueItemStatus | null = null,
        public readonly summary: string | null = null,
        public readonly error: string | null = null,
        public readonly isRunning: boolean = false,
    ) {}
}

/** The Pipeline tab's state: the encounter choice, its step rows and the halt flag. */
export class StepRunReading {
    public constructor(
        public readonly encounters: readonly StepRunEncounterOption[] = [],
        public readonly selectedEncounterUuid: string | null = null,
        public readonly rows: readonly StepRunEncounter[] = [],
        public readonly isRunning: boolean = false,
        public readonly isPipelineHalted: boolean = false,
    ) {}
}
