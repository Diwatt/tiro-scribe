import { observable, type Observable } from '@legendapp/state';
import { Container } from '@/Core/Container';
import type { DeviceState } from '../DeviceState/DeviceState';
import type { Pace } from '../ComputeBudget/Data/Pace';
import type { ActivityUnit } from './ActivityUnit';
import type { ActivityWait } from './ActivityWait';
import { ActivityPhase, PipelineActivitySnapshot } from './PipelineActivitySnapshot';

/**
 * PipelineActivity - the read-only publication of what the pipeline is doing,
 * for the dev tooling: the worker, the budget and the provisioner set the
 * values already in their hands at the point they arise, and whoever observes
 * reads snapshot$ or subscribes to it. Publishing is assignment on a fresh
 * copy only - the class owns one consistency rule: a phase other than Waiting
 * is never published with a wait attached, so a resolved wait disappears with
 * the resume it belonged to.
 */
export class PipelineActivity {
    public readonly snapshot$: Observable<PipelineActivitySnapshot> = observable(PipelineActivitySnapshot.initial());

    public setCurrentUnit(unit: ActivityUnit | null): void {
        this.snapshot$.set(this.snapshot$.get().clone().setCurrentUnit(unit));
    }

    public setLastDeviceState(state: DeviceState | null): void {
        this.snapshot$.set(this.snapshot$.get().clone().setLastDeviceState(state));
    }

    public setNbProcessables(nbProcessables: number): void {
        this.snapshot$.set(this.snapshot$.get().clone().setNbProcessables(nbProcessables));
    }

    public setPace(pace: Pace | null): void {
        this.snapshot$.set(this.snapshot$.get().clone().setPace(pace));
    }

    public setPhase(phase: ActivityPhase): void {
        const next = this.snapshot$.get().clone();
        this.snapshot$.set(phase === ActivityPhase.Waiting ? next.setPhase(phase) : next.setPhase(phase).setWait(null));
    }

    public setWait(wait: ActivityWait | null): void {
        this.snapshot$.set(this.snapshot$.get().clone().setWait(wait));
    }
}

Container.register(PipelineActivity, () => new PipelineActivity());
