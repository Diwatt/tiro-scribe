/**
 * StepNeeds - the static descriptor a step declares once for every unit: what
 * it demands from the device (catalogue capability, memory floor, accelerator
 * possibility). No thermal or battery reading ever crosses this type - the
 * budget decides, the step only states its needs. The execution mode is not a
 * need: the processing profile chooses it (plan § 3).
 */
export class StepNeeds {
    public readonly capability: string | null;
    public readonly estimatedRamBytes: number;
    public readonly canUseAccelerator: boolean;

    public constructor(descriptor: { capability: string | null; estimatedRamBytes: number; canUseAccelerator: boolean }) {
        this.capability = descriptor.capability;
        this.estimatedRamBytes = descriptor.estimatedRamBytes;
        this.canUseAccelerator = descriptor.canUseAccelerator;
    }
}
