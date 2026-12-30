import { Container } from '@/Core/Container';
import type { DeviceState } from '../DeviceState/Value/DeviceState';
import type { Pace } from '../Throttle/Pace/Value/Pace';
import type { ActivityStepJob } from './Value/ActivityStepJob';
import type { ActivityWait } from './Value/ActivityWait';
import type { FinishedStepJob } from './Value/FinishedStepJob';
import { ActivityPhase, PipelineActivityReading } from './Value/PipelineActivityReading';

/**
 * PipelineActivity - the read-only publication of what the pipeline is doing,
 * for the dev tooling: the worker, the throttle and the retry set the values
 * already in their hands at the point they arise, and whoever observes reads
 * getReading() or subscribes. Publishing is assignment on a fresh copy only
 * - the class owns one consistency rule: a phase other than Waiting is never
 * published with a wait attached, so a resolved wait disappears with the
 * resume it belonged to. Plain subscribe/getReading on purpose: the
 * observable adaptation is dev-console wiring, not pipeline plumbing.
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
        this.publish(this.reading.clone().setCurrentStepJob(job));
    }

    public setLastJob(lastJob: FinishedStepJob | null): void {
        this.publish(this.reading.clone().setLastJob(lastJob));
    }

    public setLastDeviceState(state: DeviceState | null): void {
        this.publish(this.reading.clone().setLastDeviceState(state));
    }

    public setNbProcessables(nbProcessables: number): void {
        this.publish(this.reading.clone().setNbProcessables(nbProcessables));
    }

    public setPace(pace: Pace | null): void {
        this.publish(this.reading.clone().setPace(pace));
    }

    public setPhase(phase: ActivityPhase): void {
        const next = this.reading.clone();
        this.publish(phase === ActivityPhase.Waiting ? next.setPhase(phase) : next.setPhase(phase).setWait(null));
    }

    public setWait(wait: ActivityWait | null): void {
        this.publish(this.reading.clone().setWait(wait));
    }

    private publish(next: PipelineActivityReading): void {
        this.reading = next;
        for (const listener of this.listeners) {
            listener(next);
        }
    }
}

Container.register(PipelineActivity, () => new PipelineActivity());
