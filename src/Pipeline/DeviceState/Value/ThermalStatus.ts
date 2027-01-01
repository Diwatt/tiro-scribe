/**
 * ThermalStatus - the unified thermal level of the device: Android's
 * PowerManager thermal status (API 29+) and iOS's ProcessInfo.thermalState
 * (Shutdown is Android-only). Unknown marks a reading the platform could not
 * answer: the device still has a state, this one reading of it is missing.
 */
export enum ThermalStatus {
    Nominal = 'nominal',
    Light = 'light',
    Moderate = 'moderate',
    Severe = 'severe',
    Critical = 'critical',
    Shutdown = 'shutdown',
    Unknown = 'unknown',
}
