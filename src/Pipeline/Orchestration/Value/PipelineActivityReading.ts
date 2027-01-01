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
 * PipelineActivityReading - one reading of what the pipeline is doing: the
 * phase of the processing loop, the job running at the moment, the wait it
 * holds inside, the pace the throttle last granted, the last device state the
 * throttle read and the processable count the worker last saw.
 */
export class PipelineActivityReading {
    public constructor(
        public readonly phase: ActivityPhase,
        public readonly currentStepJob: ActivityStepJob | null,
        public readonly wait: ActivityWait | null,
        public readonly pace: Pace | null,
        public readonly lastDeviceState: DeviceState | null,
        public readonly nbProcessables: number,
        public readonly lastJob: FinishedStepJob | null = null,
    ) {}

    /** The state before the pipeline ever ran. */
    public static initial(): PipelineActivityReading {
        return new PipelineActivityReading(ActivityPhase.Idle, null, null, null, null, 0);
    }

    public withCurrentStepJob(currentStepJob: ActivityStepJob | null): PipelineActivityReading {
        return new PipelineActivityReading(
            this.phase,
            currentStepJob,
            this.wait,
            this.pace,
            this.lastDeviceState,
            this.nbProcessables,
            this.lastJob,
        );
    }

    public withLastDeviceState(lastDeviceState: DeviceState | null): PipelineActivityReading {
        return new PipelineActivityReading(
            this.phase,
            this.currentStepJob,
            this.wait,
            this.pace,
            lastDeviceState,
            this.nbProcessables,
            this.lastJob,
        );
    }

    public withLastJob(lastJob: FinishedStepJob | null): PipelineActivityReading {
        return new PipelineActivityReading(
            this.phase,
            this.currentStepJob,
            this.wait,
            this.pace,
            this.lastDeviceState,
            this.nbProcessables,
            lastJob,
        );
    }

    public withNbProcessables(nbProcessables: number): PipelineActivityReading {
        return new PipelineActivityReading(
            this.phase,
            this.currentStepJob,
            this.wait,
            this.pace,
            this.lastDeviceState,
            nbProcessables,
            this.lastJob,
        );
    }

    public withPace(pace: Pace | null): PipelineActivityReading {
        return new PipelineActivityReading(
            this.phase,
            this.currentStepJob,
            this.wait,
            pace,
            this.lastDeviceState,
            this.nbProcessables,
            this.lastJob,
        );
    }

    public withPhase(phase: ActivityPhase): PipelineActivityReading {
        return new PipelineActivityReading(
            phase,
            this.currentStepJob,
            this.wait,
            this.pace,
            this.lastDeviceState,
            this.nbProcessables,
            this.lastJob,
        );
    }

    public withWait(wait: ActivityWait | null): PipelineActivityReading {
        return new PipelineActivityReading(
            this.phase,
            this.currentStepJob,
            wait,
            this.pace,
            this.lastDeviceState,
            this.nbProcessables,
            this.lastJob,
        );
    }
}
