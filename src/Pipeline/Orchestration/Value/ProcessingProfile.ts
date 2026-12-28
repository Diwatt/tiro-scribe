import { Container } from '@/Core/Container';
import { ExecutionMode } from '@/Entity/Value/ExecutionMode';
import type { StepKey } from '@/Entity/Value/StepKey';
import { TranscriptionTiming } from '@/Entity/Value/TranscriptionTiming';

/**
 * ProcessingProfile - which execution mode every step follows (plan § 3): the
 * user setting and the device tier choose the profile, the queue writes the
 * mode on each QueueItem at creation, the worker reads it back and the throttle
 * applies it. One source of truth per item: changing the QueueItem mode
 * changes the behavior without touching the steps.
 *
 * Today the Default profile runs every step of the background graph in
 * background; the plan's live vad and segmenting land with lot (e) and will
 * make getModeOf vary per step.
 */
export class ProcessingProfile {
    /** Build through the named factories - the parameterless constructor
     * builds the shipped default and exists for the Container registration. */
    public constructor(private readonly modeOf: (stepKey: StepKey) => ExecutionMode = () => ExecutionMode.Background) {}

    /** The shipped profile: everything in the background, dosed by the throttle. */
    public static default(): ProcessingProfile {
        return new ProcessingProfile(() => ExecutionMode.Background);
    }

    /** The constrained phone profile: nothing runs off the charger. */
    public static lowEndPhone(): ProcessingProfile {
        return new ProcessingProfile(() => ExecutionMode.OnCharge);
    }

    /** The explicit user demand: everything on-demand for this session. */
    public static transcribeNow(): ProcessingProfile {
        return new ProcessingProfile(() => ExecutionMode.Now);
    }

    /** The mode a timing selects for new and pending items. Charging timings
     * wait for the charger; anything else follows the shipped dosed profile.
     * The night window is not enforced yet: night behaves like charging. */
    public static modeOfTiming(timing: TranscriptionTiming): ExecutionMode {
        switch (timing) {
            case TranscriptionTiming.Charging:
            case TranscriptionTiming.ChargingAtNight:
                return ExecutionMode.OnCharge;
            default:
                return ExecutionMode.Background;
        }
    }

    public getModeOf(_stepKey: StepKey): ExecutionMode {
        // The per-step mapping of the plan's Default profile (vad and
        // segmenting live) lands with lot (e); today every step follows the
        // profile's single mode.
        return this.modeOf(_stepKey);
    }
}

Container.register(ProcessingProfile, () => ProcessingProfile.default());
