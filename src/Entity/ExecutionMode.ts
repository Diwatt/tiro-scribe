/**
 * ExecutionMode - when a step may run (docs/plan-pipeline-live-differe.md § 3):
 * live (during the recording), background (dosed between units), onCharge
 * (only while plugged) or now (user-triggered, full power). The column exists
 * from the socle lot on; the scheduler ignores it until the dosage lot (b).
 */
export enum ExecutionMode {
    Live = 'live',
    Background = 'background',
    OnCharge = 'onCharge',
    Now = 'now',
}
