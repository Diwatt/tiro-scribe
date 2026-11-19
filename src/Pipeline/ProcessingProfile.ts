import { Container } from '@/Core/Container';
import { ExecutionMode } from '@/Entity/ExecutionMode';
import type { StepKey } from '@/Entity/StepKey';

/** The processing profiles the queue can follow (plan-pipeline-live-differe.md § 3). */
export enum ProcessingProfileKind {
    Default = 'default',
    LowEndPhone = 'low-end-phone',
    Now = 'now',
}

/**
 * ProcessingProfile - which execution mode every step follows (plan § 3): the
 * user setting and the device tier choose the profile, the queue writes the
 * mode on each QueueItem at creation, the worker reads it back and the budget
 * applies it. One source of truth per item: changing the QueueItem mode
 * changes the behavior without touching the steps.
 *
 * Today the Default profile runs every step of the deferred graph in
 * background; the plan's live vad and windowing land with lot (e) and will
 * make getModeOf vary per step.
 */
export class ProcessingProfile {
    /** Build through the named factories - the constructor exists for the
     * Container registration only. */
    public constructor(private readonly kind: ProcessingProfileKind) {}

    /** The shipped profile: everything deferred, dosed by the budget. */
    public static default(): ProcessingProfile {
        return new ProcessingProfile(ProcessingProfileKind.Default);
    }

    /** The constrained phone profile: nothing runs off the charger. */
    public static lowEndPhone(): ProcessingProfile {
        return new ProcessingProfile(ProcessingProfileKind.LowEndPhone);
    }

    /** The explicit user demand: everything on-demand for this session. */
    public static now(): ProcessingProfile {
        return new ProcessingProfile(ProcessingProfileKind.Now);
    }

    public getModeOf(_stepKey: StepKey): ExecutionMode {
        // The per-step mapping of the plan's Default profile (vad and
        // windowing live) lands with lot (e); today every step follows the
        // profile's single mode.
        switch (this.kind) {
            case ProcessingProfileKind.LowEndPhone:
                return ExecutionMode.OnCharge;
            case ProcessingProfileKind.Now:
                return ExecutionMode.Now;
            case ProcessingProfileKind.Default:
                return ExecutionMode.Background;
        }
    }
}

Container.register(ProcessingProfile, () => ProcessingProfile.default());
