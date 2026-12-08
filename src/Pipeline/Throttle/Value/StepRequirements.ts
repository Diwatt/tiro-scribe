/**
 * StepRequirements - the static descriptor a step declares once for every job: what
 * it demands from the device (catalogue capabilities, memory floor, accelerator
 * possibility). A job may hold several models at once (the speaker
 * attribution holds the vad and the speaker_id capabilities together): the
 * list is the job's whole demand and estimatedRamBytes covers every model on
 * it. The runtime memory gate reads the OS pressure signal instead of this
 * estimate: estimatedRamBytes stays the declared floor the HardwareVerifier
 * device gate (M6) will judge against the device total. No thermal or battery
 * reading ever crosses this type - the throttle decides, the step only states
 * its requirements. The execution mode is not a requirement: the processing
 * profile chooses it (plan § 3).
 */
export class StepRequirements {
    public readonly capabilities: readonly string[];
    public readonly estimatedRamBytes: number;
    public readonly canUseAccelerator: boolean;

    public constructor(descriptor: { capabilities: readonly string[]; estimatedRamBytes: number; canUseAccelerator: boolean }) {
        this.capabilities = descriptor.capabilities;
        this.estimatedRamBytes = descriptor.estimatedRamBytes;
        this.canUseAccelerator = descriptor.canUseAccelerator;
    }
}
