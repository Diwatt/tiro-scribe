import type { StepKey } from '@/Entity/Value/StepKey';

export enum LifecycleActionKind {
    Run = 'run',
    FailJob = 'fail-job',
    Pause = 'pause',
    Resume = 'resume',
    Crash = 'crash',
    Restart = 'restart',
    BumpVersion = 'bump-version',
    FailDestroy = 'fail-destroy',
}

export interface LifecycleAction {
    readonly kind: LifecycleActionKind;
    readonly step: StepKey;
    readonly crashAfter: number;
}
