import type { GrantedAdmission } from './GrantedAdmission';
import type { RefusedAdmission } from './RefusedAdmission';
import type { WaitingAdmission } from './WaitingAdmission';

/** Why an admission waits: reason values serve the logs only, never a decision. */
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

/** Why an admission was refused: reason values serve the logs only, never a decision. */
export enum RefusedReason {
    RecordingInProgress = 'recording-in-progress',
    GentleDuringRecordingDisabled = 'gentle-during-recording-disabled',
}

/** The throttle's answer to one job request: narrow it on `verdict`. The worker reads it, never a device event. */
export type JobAdmission = GrantedAdmission | WaitingAdmission | RefusedAdmission;
