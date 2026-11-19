/**
 * StepNeeds - the static descriptor a step declares once for every unit: what
 * it demands from the device (model, memory floor, accelerator possibility)
 * and its execution regime (onChargeOnly: the unit only runs while the phone
 * is charging). No thermal or battery reading ever crosses this type - the
 * budget decides, the step only states its needs.
 */
export class StepNeeds {
    public constructor(
        public readonly modelId: string | null,
        public readonly estimatedRamBytes: number,
        public readonly canUseAccelerator: boolean,
        public readonly isOnChargeOnly: boolean,
    ) {}
}
