/**
 * StepNeeds - the static descriptor a step declares once for every unit: what
 * it demands from the device (model, memory floor, accelerator possibility).
 * No thermal or battery reading ever crosses this type - the budget decides,
 * the step only states its needs. The execution mode is not a need: the
 * processing profile chooses it (plan § 3).
 */
export class StepNeeds {
    public readonly modelId: string | null;
    public readonly estimatedRamBytes: number;
    public readonly canUseAccelerator: boolean;

    public constructor(descriptor: { modelId: string | null; estimatedRamBytes: number; canUseAccelerator: boolean }) {
        this.modelId = descriptor.modelId;
        this.estimatedRamBytes = descriptor.estimatedRamBytes;
        this.canUseAccelerator = descriptor.canUseAccelerator;
    }
}
