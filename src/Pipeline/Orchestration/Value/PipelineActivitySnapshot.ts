import type { DeviceState } from '../../DeviceState/Value/DeviceState';
import type { Pace } from '../../Throttle/Pace/Value/Pace';
import type { ActivityStepJob } from './ActivityStepJob';
import type { ActivityWait } from './ActivityWait';
import type { FinishedStepJob } from './FinishedStepJob';

/** The phase of the one processing loop: idle holds no loop, processing runs
 * jobs, waiting holds inside a throttle wait, paused holds a requested stop. */
export enum ActivityPhase {
    Idle = 'idle',
    Processing = 'processing',
    Waiting = 'waiting',
    Paused = 'paused',
}

/**
 * PipelineActivitySnapshot - one reading of what the pipeline is doing: the
 * phase of the processing loop, the job running at the moment, the wait it holds
 * inside, the pace the throttle last granted, the last device state the throttle
 * read and the processable count the worker last saw. Fields are set on a
 * copy: the writers chain on the copy they will publish, a reader keeps the
 * instance it holds frozen.
 */
export class PipelineActivitySnapshot {
    public constructor(
        public phase: ActivityPhase,
        public currentStepJob: ActivityStepJob | null,
        public wait: ActivityWait | null,
        public pace: Pace | null,
        public lastDeviceState: DeviceState | null,
        public nbProcessables: number,
        public lastJob: FinishedStepJob | null = null,
    ) {}

    /** The state before the pipeline ever ran. */
    public static initial(): PipelineActivitySnapshot {
        return new PipelineActivitySnapshot(ActivityPhase.Idle, null, null, null, null, 0);
    }

    /** The instance a writer mutates and publishes next: Legend notifies on
     * the new reference, the readers keep theirs untouched. */
    public clone(): PipelineActivitySnapshot {
        return new PipelineActivitySnapshot(
            this.phase,
            this.currentStepJob,
            this.wait,
            this.pace,
            this.lastDeviceState,
            this.nbProcessables,
            this.lastJob,
        );
    }

    public setLastJob(lastJob: FinishedStepJob | null): this {
        this.lastJob = lastJob;

        return this;
    }

    public setCurrentStepJob(currentStepJob: ActivityStepJob | null): this {
        this.currentStepJob = currentStepJob;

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
