import type { DeviceState } from '../DeviceState/DeviceState';
import type { Pace } from '../ComputeBudget/Data/Pace';
import type { ActivityUnit } from './ActivityUnit';
import type { ActivityWait } from './ActivityWait';

/** The phase of the one processing loop: idle holds no loop, processing runs
 * units, waiting holds inside a budget wait, paused holds a requested stop. */
export enum ActivityPhase {
    Idle = 'idle',
    Processing = 'processing',
    Waiting = 'waiting',
    Paused = 'paused',
}

/**
 * PipelineActivitySnapshot - one reading of what the pipeline is doing: the
 * phase of the processing loop, the unit running at the moment, the wait it holds
 * inside, the pace the budget last granted, the last device state the budget
 * read and the processable count the worker last saw. Fields are set on a
 * copy: the writers chain on the copy they will publish, a reader keeps the
 * instance it holds frozen.
 */
export class PipelineActivitySnapshot {
    public constructor(
        public phase: ActivityPhase,
        public currentUnit: ActivityUnit | null,
        public wait: ActivityWait | null,
        public pace: Pace | null,
        public lastDeviceState: DeviceState | null,
        public nbProcessables: number,
    ) {}

    /** The state before the pipeline ever ran. */
    public static initial(): PipelineActivitySnapshot {
        return new PipelineActivitySnapshot(ActivityPhase.Idle, null, null, null, null, 0);
    }

    /** The instance a writer mutates and publishes next: Legend notifies on
     * the new reference, the readers keep theirs untouched. */
    public clone(): PipelineActivitySnapshot {
        return new PipelineActivitySnapshot(this.phase, this.currentUnit, this.wait, this.pace, this.lastDeviceState, this.nbProcessables);
    }

    public setCurrentUnit(currentUnit: ActivityUnit | null): this {
        this.currentUnit = currentUnit;

        return this;
    }

    public setLastDeviceState(lastDeviceState: DeviceState | null): this {
        this.lastDeviceState = lastDeviceState;

        return this;
    }

    public setNbProcessables(nbProcessables: number): this {
        this.nbProcessables = nbProcessables;

        return this;
    }

    public setPace(pace: Pace | null): this {
        this.pace = pace;

        return this;
    }

    public setPhase(phase: ActivityPhase): this {
        this.phase = phase;

        return this;
    }

    public setWait(wait: ActivityWait | null): this {
        this.wait = wait;

        return this;
    }
}
