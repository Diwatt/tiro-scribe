/** What lifts a wait: the throttle turns the condition into the until promise
 * - the charger through the device state reader, the cooling on the learned
 * probe, the session end and the power saver on a re-check delay. */
export enum ResumeCondition {
    ChargerConnected = 'charging',
    DeviceCooled = 'cooling',
    RecordingEnded = 'recording-end',
    PowerSaverDisabled = 'power-saver',
}
