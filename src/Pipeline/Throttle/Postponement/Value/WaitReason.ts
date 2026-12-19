/** Why a permission waits: reason values serve the logs only, never a decision. */
export enum WaitReason {
    CooldownPause = 'cooldown-pause',
    MemoryInsufficient = 'memory-insufficient',
    ModelUnavailable = 'model-unavailable',
    ChargingRequired = 'charging-required',
    WaitingForRecording = 'waiting-for-recording',
    BatteryLow = 'battery-low',
    BatteryReservedForRecording = 'battery-reserved-for-recording',
    ThermalSevereOrWorse = 'thermal-severe-or-worse',
    ThermalModerateOrWorse = 'thermal-moderate-or-worse',
    ThermalLightOrWorse = 'thermal-light-or-worse',
    ThermalHeadroomLow = 'thermal-headroom-low',
    PowerSaverActive = 'power-saver-active',
    ProcessingFailed = 'processing-failed',
}
