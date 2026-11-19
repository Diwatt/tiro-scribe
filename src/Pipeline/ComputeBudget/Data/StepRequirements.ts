/**
 * StepRequirements - the static descriptor a step declares once for every unit: what
 * it demands from the device (model, memory floor, accelerator possibility).
 * No thermal or battery data ever crosses this type - the budget decides, the
 * step only states its needs.
 */
export class StepRequirements {
    private constructor(
        public readonly modelId: string | null,
        public readonly estimatedRamBytes: number,
        public readonly canUseAccelerator: boolean,
    ) {}

    public static create(modelId: string | null, estimatedRamBytes: number, canUseAccelerator: boolean): StepRequirements {
        return new StepRequirements(modelId, estimatedRamBytes, canUseAccelerator);
    }
}
