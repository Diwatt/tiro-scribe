import { PipelineException } from '@/Exception';
import type { Pace } from '../Pace/Value/Pace';

/** The phases of the throttle's job slot. */
export enum JobSlotPhase {
    Free = 'free',
    Reserving = 'reserving',
    Running = 'running',
}

/**
 * JobSlot - the throttle's single-job lifecycle: Free, Reserving while the
 * reserver readies it, Running once granted. Every transition answers a new
 * slot and refuses an impossible one (fail-fast).
 */
export class JobSlot {
    private constructor(
        public readonly phase: JobSlotPhase,
        public readonly runningPace: Pace | null,
    ) {}

    public static free(): JobSlot {
        return new JobSlot(JobSlotPhase.Free, null);
    }

    public assertFree(): void {
        if (this.phase !== JobSlotPhase.Free) {
            throw new PipelineException(`The throttle already holds a job (phase ${this.phase})`);
        }
    }

    /** The pace of the running job: only the Running phase carries one. */
    public getRunningPace(): Pace {
        if (this.phase !== JobSlotPhase.Running || this.runningPace === null) {
            throw new PipelineException(`The throttle holds no running job (phase ${this.phase})`);
        }

        return this.runningPace;
    }

    /** Free -> Reserving: a second request while one is reserved or running is a bug. */
    public withReserving(): JobSlot {
        this.assertFree();

        return new JobSlot(JobSlotPhase.Reserving, null);
    }

    /** Reserving -> Running: only a granted reserver reaches the job. */
    public withRunning(pace: Pace): JobSlot {
        if (this.phase !== JobSlotPhase.Reserving) {
            throw new PipelineException(
                `Cannot mark a job running from the throttle phase ${this.phase} (expected ${JobSlotPhase.Reserving})`,
            );
        }

        return new JobSlot(JobSlotPhase.Running, pace);
    }

    /** Any phase -> Free: a finished job, an abandoned reservation, the pass end. */
    public withFree(): JobSlot {
        return new JobSlot(JobSlotPhase.Free, null);
    }
}
