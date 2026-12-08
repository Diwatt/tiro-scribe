/**
 * ThermalStatus - the unified thermal level of the device: Android maps its
 * PowerManager thermal status (API 29+, NONE..SHUTDOWN) and iOS its
 * ProcessInfo.thermalState (nominal, fair, serious, critical — Shutdown is
 * Android-only).
 */
export enum ThermalStatus {
    Nominal = 'nominal',
    Light = 'light',
    Moderate = 'moderate',
    Severe = 'severe',
    Critical = 'critical',
    Shutdown = 'shutdown',
}
