/**
 * StepNeeds - the static descriptor a step declares once for every unit: what
 * it demands from the device (catalogue capabilities, memory floor, accelerator
 * possibility). A unit may hold several models at once (the speaker
 * attribution holds the vad and the speaker_id capabilities together): the
 * list is the unit's whole demand and estimatedRamBytes covers every model on
 * it. No thermal or battery reading ever crosses this type - the budget
 * decides, the step only states its needs. The execution mode is not a need:
 * the processing profile chooses it (plan § 3).
 */
export class StepNeeds {
    public readonly capabilities: readonly string[];
    public readonly estimatedRamBytes: number;
    public readonly canUseAccelerator: boolean;

    public constructor(descriptor: { capabilities: readonly string[]; estimatedRamBytes: number; canUseAccelerator: boolean }) {
        this.capabilities = descriptor.capabilities;
        this.estimatedRamBytes = descriptor.estimatedRamBytes;
        this.canUseAccelerator = descriptor.canUseAccelerator;
    }
}
