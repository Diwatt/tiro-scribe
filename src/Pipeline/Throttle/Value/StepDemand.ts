/**
 * StepDemand - the static descriptor a step declares for every job: what it
 * demands from the device (catalogue capabilities, memory floor). The runtime
 * memory gate reads the OS pressure signal instead, so estimatedRamBytes stays
 * the declared floor a device gate judges.
 */
export class StepDemand {
    public readonly capabilities: readonly string[];
    public readonly estimatedRamBytes: number;

    public constructor(descriptor: { capabilities: readonly string[]; estimatedRamBytes: number }) {
        this.capabilities = descriptor.capabilities;
        this.estimatedRamBytes = descriptor.estimatedRamBytes;
    }
}
