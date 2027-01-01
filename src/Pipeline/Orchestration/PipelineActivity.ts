import { Container } from '@/Core/Container';
import type { DeviceState } from '../DeviceState/Value/DeviceState';
import type { Pace } from '../Throttle/Pace/Value/Pace';
import type { ActivityStepJob } from './Value/ActivityStepJob';
import type { ActivityWait } from './Value/ActivityWait';
import type { FinishedStepJob } from './Value/FinishedStepJob';
import { ActivityPhase, PipelineActivityReading } from './Value/PipelineActivityReading';

/**
 * PipelineActivity - the read-only publication of what the pipeline is doing,
 * for the dev tooling. Publishing is assignment on a fresh copy only; its
 * consistency rule: a phase other than Waiting is never published with a wait
 * attached, so a resolved wait disappears with the resume it belonged to.
 */
export class PipelineActivity {
    private reading: PipelineActivityReading = PipelineActivityReading.initial();
    private readonly listeners = new Set<(reading: PipelineActivityReading) => void>();

    public getReading(): PipelineActivityReading {
        return this.reading;
    }

    /** Subscribes to every published reading; the returned function unsubscribes. */
    public subscribe(listener: (reading: PipelineActivityReading) => void): () => void {
        this.listeners.add(listener);

        return () => {
            this.listeners.delete(listener);
        };
    }

    public setCurrentStepJob(job: ActivityStepJob | null): void {
        this.publish(this.reading.withCurrentStepJob(job));
    }

    public setLastJob(lastJob: FinishedStepJob | null): void {
        this.publish(this.reading.withLastJob(lastJob));
    }

    public setLastDeviceState(state: DeviceState | null): void {
        this.publish(this.reading.withLastDeviceState(state));
    }

    public setNbProcessables(nbProcessables: number): void {
        this.publish(this.reading.withNbProcessables(nbProcessables));
    }

    public setPace(pace: Pace | null): void {
        this.publish(this.reading.withPace(pace));
    }

    public setPhase(phase: ActivityPhase): void {
        const next = this.reading.withPhase(phase);
        this.publish(phase === ActivityPhase.Waiting ? next : next.withWait(null));
    }

    public setWait(wait: ActivityWait | null): void {
        this.publish(this.reading.withWait(wait));
    }

    private publish(next: PipelineActivityReading): void {
        this.reading = next;
        for (const listener of this.listeners) {
            listener(next);
        }
    }
}

Container.register(PipelineActivity, () => new PipelineActivity());
